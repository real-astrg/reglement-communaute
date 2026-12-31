import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const INTERNAL_DOMAIN = "membres.invalid";

// Empreinte SHA-256 (hexadécimal) d'un texte : même calcul que la base de données pour les invitations.
async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method !== "POST") return json({ ok: false, error: "Méthode non autorisée." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const body = await req.json().catch(() => null);
  const admin = createClient(url, service);

  // ---- Action "lookup" : retrouver l'adresse technique d'un pseudonyme (reconnexion) ----
  if (body?.action === "lookup") {
    const fake = `inconnu@${INTERNAL_DOMAIN}`;
    const wanted = typeof body?.nickname === "string" ? body.nickname.trim().toLowerCase() : "";
    if (wanted.length < 2 || wanted.length > 32) return json({ ok: true, email: fake });
    const { data: rows } = await admin.from("profiles").select("id,nickname");
    const profile = rows?.find((r) => String(r.nickname).toLowerCase() === wanted);
    if (!profile) return json({ ok: true, email: fake });
    const { data: found } = await admin.auth.admin.getUserById(profile.id);
    const email = found?.user?.email ?? "";
    return json({ ok: true, email: email.endsWith("@" + INTERNAL_DOMAIN) ? email : fake });
  }

  // ---- Toutes les actions suivantes demandent une session (même anonyme) ----
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ ok: false, error: "Connexion requise." }, 401);

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return json({ ok: false, error: "Session invalide." }, 401);

  // ---- Action "request" : demander un compte, à accepter ensuite par un administrateur ----
  if (body?.action === "request") {
    const nickname = typeof body?.nickname === "string" ? body.nickname.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (nickname.length < 2 || nickname.length > 32 || /[<>]/.test(nickname))
      return json({ ok: false, error: "Pseudonyme invalide (2 à 32 caractères)." }, 400);
    if (!message || message.length > 200) return json({ ok: false, error: "Indiquez qui vous êtes (200 caractères maximum)." }, 400);
    if (password.length < 8 || new TextEncoder().encode(password).length > 72)
      return json({ ok: false, error: "Mot de passe invalide (8 caractères minimum)." }, 400);
    if (user.email) return json({ ok: false, error: "Vous avez déjà un compte ou une demande en cours." }, 403);

    const { data: mine } = await admin.from("profiles").select("id").eq("id", user.id).maybeSingle();
    if (mine) return json({ ok: false, error: "Vous avez déjà un compte." }, 409);
    const { data: rows } = await admin.from("profiles").select("nickname");
    if (rows?.some((r) => String(r.nickname).toLowerCase() === nickname.toLowerCase()))
      return json({ ok: false, error: "Ce pseudonyme est déjà pris." }, 409);
    const { count } = await admin.from("account_requests").select("user_id", { count: "exact", head: true });
    if ((count ?? 0) >= 20) return json({ ok: false, error: "Trop de demandes en attente. Réessayez plus tard." }, 429);

    const { error: insertError } = await admin.from("account_requests").insert({ user_id: user.id, nickname, message });
    if (insertError) {
      if (insertError.code === "23505") return json({ ok: false, error: "Une demande existe déjà pour ce pseudonyme." }, 409);
      return json({ ok: false, error: "Impossible d'enregistrer la demande." }, 500);
    }
    const { error: pwError } = await admin.auth.admin.updateUserById(user.id, {
      email: `${user.id}@${INTERNAL_DOMAIN}`,
      password,
      email_confirm: true,
    });
    if (pwError) {
      console.error("request password setup failed:", pwError.message);
      await admin.from("account_requests").delete().eq("user_id", user.id);
      return json({ ok: false, error: "Impossible de créer le mot de passe." }, 500);
    }
    return json({ ok: true });
  }

  // ---- Action "redeem" : échanger un lien d'invitation contre un compte (ou un nouveau mot de passe) ----
  if (body?.action === "redeem") {
    const token = typeof body?.token === "string" ? body.token.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!/^[0-9a-f]{64}$/.test(token)) return json({ ok: false, error: "Lien d'invitation invalide ou expiré." }, 400);
    if (password.length < 8 || new TextEncoder().encode(password).length > 72)
      return json({ ok: false, error: "Mot de passe invalide (8 caractères minimum)." }, 400);

    // Consommation atomique : un seul appel peut réussir, même si deux personnes ouvrent le lien en même temps.
    const nowIso = new Date().toISOString();
    const { data: claimed, error: claimError } = await admin
      .from("invitations")
      .update({ used_at: nowIso })
      .eq("token_hash", await sha256Hex(token))
      .is("used_at", null)
      .is("revoked_at", null)
      .gt("expires_at", nowIso)
      .select("id,nickname,member_id");
    if (claimError) return json({ ok: false, error: "Impossible de vérifier le lien." }, 500);
    const inv = claimed?.[0];
    if (!inv) return json({ ok: false, error: "Lien d'invitation invalide ou expiré." }, 400);

    // Si la suite échoue, on "rend" le lien pour qu'il ne soit pas perdu.
    const giveBack = async () => { await admin.from("invitations").update({ used_at: null }).eq("id", inv.id); };

    // Cas 1 : réinitialisation du mot de passe d'un membre existant
    if (inv.member_id) {
      const { data: target } = await admin.auth.admin.getUserById(inv.member_id);
      const { data: prof } = await admin.from("profiles").select("id,nickname").eq("id", inv.member_id).maybeSingle();
      if (!target?.user || !prof) { await giveBack(); return json({ ok: false, error: "Ce compte n'existe plus." }, 404); }
      const currentEmail = target.user.email ?? "";
      if (currentEmail && !currentEmail.endsWith("@" + INTERNAL_DOMAIN)) {
        await giveBack();
        return json({ ok: false, error: "Ce compte ne peut pas être modifié ici." }, 403);
      }
      const email = `${inv.member_id}@${INTERNAL_DOMAIN}`;
      const { error: resetError } = await admin.auth.admin.updateUserById(inv.member_id, { email, password, email_confirm: true });
      if (resetError) {
        console.error("reset failed:", resetError.message);
        await giveBack();
        return json({ ok: false, error: "Impossible de changer le mot de passe." }, 500);
      }
      return json({ ok: true, reset: true, nickname: prof.nickname, email });
    }

    // Cas 2 : création d'un nouveau membre à partir de la session anonyme de cette personne
    const currentEmail = user.email ?? "";
    if (currentEmail && !currentEmail.endsWith("@" + INTERNAL_DOMAIN)) {
      await giveBack();
      return json({ ok: false, error: "Ce compte ne peut pas être modifié ici." }, 403);
    }
    const { data: already } = await admin.from("profiles").select("id").eq("id", user.id).maybeSingle();
    if (already) {
      await giveBack();
      return json({ ok: false, error: "Ouvrez ce lien dans une fenêtre où vous n'êtes pas connecté." }, 409);
    }
    const { error: profileError } = await admin.from("profiles").insert({
      id: user.id,
      nickname: inv.nickname,
      role: "member",
      verified: true,
      verified_at: nowIso,
    });
    if (profileError) {
      await giveBack();
      if (profileError.code === "23505") return json({ ok: false, error: "Ce pseudonyme est déjà pris. Demandez un nouveau lien à un administrateur." }, 409);
      return json({ ok: false, error: "Impossible d'enregistrer le profil." }, 500);
    }
    const email = `${user.id}@${INTERNAL_DOMAIN}`;
    const { error: pwError } = await admin.auth.admin.updateUserById(user.id, { email, password, email_confirm: true });
    if (pwError) {
      console.error("redeem password setup failed:", pwError.message);
      await admin.from("profiles").delete().eq("id", user.id);
      await giveBack();
      return json({ ok: false, error: "Impossible de créer le mot de passe." }, 500);
    }
    return json({ ok: true, reset: false, nickname: inv.nickname, email });
  }

  // Aucune autre action : on n'entre que par une demande de compte ou une invitation.
  return json({ ok: false, error: "Action inconnue. Rechargez la page." }, 400);
});
