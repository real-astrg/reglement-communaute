/* Brain Not Found : code commun à toutes les pages (en-tête, connexion, session). */
const SUPABASE_URL = "https://jbpvjcjdbfiaeyfyjlnz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_qP2j0XgSeZOjaYytKSWVXg_Qp89T4DZ";

const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("REMPLACER") && !SUPABASE_ANON_KEY.includes("REMPLACER");
const sb = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
let currentUser = null;
let currentProfile = null;

const $ = (id) => document.getElementById(id);
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function requireConfig(){if(!sb){toast("Le site doit d'abord être configuré avec Supabase.");return false}return true}
function isAdmin(){return currentProfile?.role==="admin"}
function isMember(){return currentProfile?.role==="member"||isAdmin()}
function ensureUser(){if(!currentUser){toast("Votre session a expiré. Reconnectez-vous.");return false}return true}

/* ---- En-tête, fenêtres de connexion, pied de page et message : insérés sur chaque page ---- */
const HEADER_HTML = `
<header class="topbar">
  <a class="brand" href="index.html" aria-label="Brain Not Found, accueil"><span class="brand-mark">B<span class="cursor">_</span></span><span class="brand-name">BRAIN NOT FOUND<span class="cursor">_</span></span></a>
  <div class="top-actions">
    <span id="session-label" class="session-label">Visiteur</span>
    <button id="login-open" class="button button-light">Espace membre</button>
    <button id="logout" class="button button-light hidden">Déconnexion</button>
  </div>
</header>`;

const DIALOGS_HTML = `
<footer class="site-footer">Brain Not Found <span>·</span> Espace indépendant <span>·</span> <button type="button" id="admin-login-open" class="footer-link">Accès admin</button> <span>·</span> <button type="button" id="contact-open" class="footer-link">Contact / Signaler un bug</button></footer>

<dialog id="login-dialog" class="dialog">
  <div class="dialog-shell">
    <button type="button" class="dialog-close" id="login-close" aria-label="Fermer">×</button>
    <div class="dialog-tabs">
      <button type="button" id="tab-first" class="dialog-tab active">Demander un compte</button>
      <button type="button" id="tab-signin" class="dialog-tab">J'ai déjà un compte</button>
    </div>

    <form id="login-form" method="dialog">
      <div class="eyebrow dark-eyebrow">ESPACE MEMBRE</div>
      <h2>Demander un compte</h2>
      <p class="muted">Choisissez vos identifiants. Un administrateur devra accepter votre demande avant que vous puissiez vous connecter.</p>
      <label for="nickname">Pseudonyme</label>
      <input id="nickname" maxlength="32" required autocomplete="username" placeholder="Votre pseudonyme">
      <label for="request-message">Qui êtes-vous ? (pour que l'on vous reconnaisse)</label>
      <input id="request-message" maxlength="200" required autocomplete="off" placeholder="Prénom ou nom dans le groupe WhatsApp">
      <label for="new-password">Mot de passe (8 caractères minimum)</label>
      <input id="new-password" type="password" required minlength="8" maxlength="72" autocomplete="new-password" placeholder="Votre mot de passe personnel">
      <label for="new-password2">Confirmer le mot de passe</label>
      <input id="new-password2" type="password" required minlength="8" maxlength="72" autocomplete="new-password" placeholder="Retapez le mot de passe">
      <button class="button button-primary full-width" type="submit">Envoyer ma demande</button>
      <p id="login-error" class="error" role="alert"></p>
      <p class="fine-print">Retenez votre mot de passe et revenez plus tard vous connecter. Utilisez un mot de passe que vous n'employez nulle part ailleurs.</p>
    </form>

    <form id="signin-form" method="dialog" class="hidden">
      <div class="eyebrow dark-eyebrow">ESPACE MEMBRE</div>
      <h2>Se connecter</h2>
      <p class="muted">Saisissez votre pseudonyme et votre mot de passe.</p>
      <label for="signin-nickname">Pseudonyme</label>
      <input id="signin-nickname" maxlength="32" required autocomplete="username" placeholder="Votre pseudonyme">
      <label for="signin-password">Mot de passe</label>
      <input id="signin-password" type="password" required maxlength="72" autocomplete="current-password" placeholder="Votre mot de passe">
      <button class="button button-primary full-width" type="submit">Se connecter</button>
      <p id="signin-error" class="error" role="alert"></p>
      <p class="fine-print">Pas encore de compte ? Utilisez l'onglet « Demander un compte ». Mot de passe oublié ? Contactez un administrateur.</p>
    </form>
  </div>
</dialog>

<dialog id="admin-dialog" class="dialog">
  <form id="admin-login-form" method="dialog">
    <button type="button" class="dialog-close" id="admin-login-close" aria-label="Fermer">×</button>
    <div class="eyebrow dark-eyebrow">ADMINISTRATION</div>
    <h2>Connexion administrateur</h2>
    <p class="muted">Réservé aux administrateurs du site.</p>
    <label for="admin-email">Adresse e-mail</label>
    <input id="admin-email" type="email" required autocomplete="username" placeholder="votre@email.fr">
    <label for="admin-password">Mot de passe</label>
    <input id="admin-password" type="password" required autocomplete="current-password" placeholder="Votre mot de passe">
    <button class="button button-primary full-width" type="submit">Se connecter</button>
    <p id="admin-login-error" class="error" role="alert"></p>
  </form>
</dialog>

<dialog id="contact-dialog" class="dialog">
  <form id="contact-form" method="dialog">
    <button type="button" class="dialog-close" id="contact-close" aria-label="Fermer">×</button>
    <div class="eyebrow dark-eyebrow">UNE QUESTION, UN PROBLÈME ?</div>
    <h2>Nous écrire</h2>
    <label for="contact-kind">Type</label>
    <select id="contact-kind" style="width:100%;border:1px solid #dce3eb;border-radius:8px;padding:10px;font:inherit;font-size:14px;background:white;color:var(--ink)"><option value="contact">Contact</option><option value="bug">Signaler un bug</option></select>
    <p id="contact-public" class="error hidden">Attention : le texte d'un bug est publié publiquement sur GitHub. N'y mettez aucun nom ni information personnelle.</p>
    <label for="contact-body">Message</label>
    <textarea id="contact-body" rows="5" maxlength="2000" required style="width:100%;border:1px solid #dce3eb;border-radius:8px;padding:10px;font:inherit;font-size:14px;background:white;color:var(--ink)"></textarea>
    <label for="contact-reply">Pour vous répondre (facultatif)</label>
    <input id="contact-reply" maxlength="200" placeholder="Prénom WhatsApp ou e-mail">
    <button class="button button-primary full-width" type="submit">Envoyer</button>
    <p id="contact-error" class="error" role="alert"></p>
    <p class="fine-print">Ne mettez jamais de mot de passe dans votre message.</p>
    <div id="my-messages"></div>
  </form>
</dialog>

<div id="toast" class="toast" role="status"></div>`;

document.body.insertAdjacentHTML("afterbegin", HEADER_HTML);
document.body.insertAdjacentHTML("beforeend", DIALOGS_HTML);

/* ---- Animation du logo : le nom s'écrit lettre par lettre, une seule fois par visite ---- */
const LOGO_TEXT = "BRAIN NOT FOUND";
function animateLogo(){
  const brand=document.querySelector(".brand");
  const name=document.querySelector(".brand-name");
  if(!brand||!name||!name.firstChild||name.firstChild.nodeType!==3)return;
  const reduceMotion=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let alreadyPlayed=false;
  try{alreadyPlayed=sessionStorage.getItem("bnf-logo-played")==="1"}catch(_){}
  if(reduceMotion||alreadyPlayed)return;
  try{sessionStorage.setItem("bnf-logo-played","1")}catch(_){}
  const textNode=name.firstChild;
  name.style.minWidth=name.offsetWidth+"px";
  textNode.data="";
  brand.classList.add("typing");
  let shown=0;
  const timer=setInterval(()=>{
    shown++;
    textNode.data=LOGO_TEXT.slice(0,shown);
    if(shown>=LOGO_TEXT.length){
      clearInterval(timer);
      textNode.data=LOGO_TEXT;
      name.style.minWidth="";
      brand.classList.remove("typing");
    }
  },80);
}
animateLogo();

/* ---- Session ---- */
function updateHeader(){
  $("session-label").textContent=currentProfile?.nickname ? `${currentProfile.nickname}${isAdmin()?" · Admin":""}` : "Visiteur";
  $("login-open").classList.toggle("hidden",isMember());
  $("logout").classList.toggle("hidden",!isMember());
  $("admin-login-open").classList.toggle("hidden",isAdmin());
}
/* Chaque page peut définir window.pageRefresh pour se redessiner après une connexion ou une déconnexion. */
function refreshAll(){updateHeader();refreshReplies();if(typeof window.pageRefresh==="function")window.pageRefresh()}

async function loadSession(){
  if(sb){
    const {data:{session}}=await sb.auth.getSession();
    currentUser=session?.user??null;
    if(currentUser){const {data}=await sb.from("profiles").select("nickname,role").eq("id",currentUser.id).maybeSingle();currentProfile=data}
  }
  updateHeader();
}
const sessionReady=loadSession();

/* ---- Fenêtre membre : deux onglets ---- */
function setLoginTab(tab){
  const first=tab==="first";
  $("login-form").classList.toggle("hidden",!first);
  $("signin-form").classList.toggle("hidden",first);
  $("tab-first").classList.toggle("active",first);
  $("tab-signin").classList.toggle("active",!first);
}
$("tab-first").addEventListener("click",()=>setLoginTab("first"));
$("tab-signin").addEventListener("click",()=>setLoginTab("signin"));
$("login-open").addEventListener("click",()=>{if(!requireConfig())return;$("login-error").textContent="";$("signin-error").textContent="";setLoginTab("first");$("login-dialog").showModal()});
$("login-close").addEventListener("click",()=>$("login-dialog").close());

/* Une session gardée par le navigateur peut ne plus être valable (compte supprimé, session périmée).
   On la vérifie auprès du serveur : si elle est refusée, on l'efface pour repartir sur une session neuve. */
async function discardStaleSession(){
  const {data:{session}}=await sb.auth.getSession();
  if(!session)return null;
  const {data:{user},error}=await sb.auth.getUser();
  if(error&&error.name==="AuthRetryableFetchError")return session; /* simple problème de réseau : on ne touche à rien */
  if(error||!user){
    try{await sb.auth.signOut({scope:"local"})}catch(_){}
    currentUser=null;currentProfile=null;
    refreshAll();
    return null;
  }
  return session;
}

/* ---- Demande de compte : acceptée ensuite par un administrateur ---- */
$("login-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!requireConfig())return;
  $("login-error").textContent="";
  const nickname=$("nickname").value.trim(),message=$("request-message").value.trim();
  const password=$("new-password").value,confirmation=$("new-password2").value;
  if(nickname.length<2)return $("login-error").textContent="Le pseudonyme doit contenir au moins 2 caractères.";
  if(!message)return $("login-error").textContent="Indiquez qui vous êtes.";
  if(password.length<8)return $("login-error").textContent="Le mot de passe doit contenir au moins 8 caractères.";
  if(password!==confirmation)return $("login-error").textContent="Les deux mots de passe ne correspondent pas.";

  const button=e.target.querySelector('button[type="submit"]');
  button.disabled=true;
  try{
    let session=await discardStaleSession();
    if(session?.user?.email){
      /* Ancienne session d'un compte non accepté : on repart de zéro. Un administrateur, lui, n'est pas touché. */
      if(session.user.email.endsWith("@membres.invalid")&&!isMember()){await sb.auth.signOut({scope:"local"});session=null}
      else return $("login-error").textContent="Vous êtes déjà connecté. Déconnectez-vous d'abord.";
    }
    if(!session){
      const {error}=await sb.auth.signInAnonymously();
      if(error)return $("login-error").textContent=error.message;
    }

    const {data,error}=await sb.functions.invoke("join-community",{body:{action:"request",nickname,message,password}});
    if(error||!data?.ok){
      let serverMessage=data?.error;
      if(!serverMessage&&error?.context&&typeof error.context.clone==="function"){
        try{serverMessage=(await error.context.clone().json())?.error}catch(_){}
      }
      return $("login-error").textContent=serverMessage||"Envoi impossible. Réessayez dans un instant.";
    }

    await sb.auth.signOut({scope:"local"});
    currentUser=null;currentProfile=null;
    e.target.reset();
    $("login-dialog").close();
    refreshAll();
    toast("Demande envoyée. Revenez vous connecter après son acceptation.");
  }finally{
    button.disabled=false;
  }
});

/* ---- Connexion habituelle : pseudonyme + mot de passe ---- */
$("signin-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!requireConfig())return;
  $("signin-error").textContent="";
  const nickname=$("signin-nickname").value.trim(),password=$("signin-password").value;
  if(nickname.length<2||!password)return $("signin-error").textContent="Saisissez votre pseudonyme et votre mot de passe.";

  /* Un appel à la fonction serveur demande une session, même vide : on en crée une si besoin. */
  const session=await discardStaleSession();
  if(!session){
    const {error}=await sb.auth.signInAnonymously();
    if(error)return $("signin-error").textContent="Connexion impossible pour le moment. Réessayez dans un instant.";
  }

  const {data:found,error:lookupError}=await sb.functions.invoke("join-community",{body:{action:"lookup",nickname}});
  if(lookupError||!found?.email)return $("signin-error").textContent="Connexion impossible pour le moment. Réessayez dans un instant.";

  const {data,error}=await sb.auth.signInWithPassword({email:found.email,password});
  if(error||!data?.user)return $("signin-error").textContent="Pseudonyme ou mot de passe incorrect, ou demande pas encore acceptée.";

  const {data:profile}=await sb.from("profiles").select("nickname,role").eq("id",data.user.id).maybeSingle();
  if(!profile){
    await sb.auth.signOut();
    currentUser=null;currentProfile=null;refreshAll();
    return $("signin-error").textContent="Ce compte n'est pas encore accepté. Réessayez plus tard.";
  }

  currentUser=data.user;
  currentProfile=profile;
  $("signin-password").value="";
  $("login-dialog").close();
  refreshAll();
  toast("Bienvenue, "+profile.nickname+" !");
});

$("logout").addEventListener("click",async()=>{if(!sb)return;await sb.auth.signOut();currentUser=null;currentProfile=null;refreshAll();toast("Déconnexion effectuée.")});

/* ---- Connexion administrateur (e-mail + mot de passe) ---- */
$("admin-login-open").addEventListener("click",()=>{if(!requireConfig())return;$("admin-login-error").textContent="";$("admin-dialog").showModal()});
$("admin-login-close").addEventListener("click",()=>$("admin-dialog").close());
$("admin-login-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!requireConfig())return;
  $("admin-login-error").textContent="";
  const email=$("admin-email").value.trim(),password=$("admin-password").value;
  if(!email||!password)return $("admin-login-error").textContent="Saisissez l'e-mail et le mot de passe.";

  const {data,error}=await sb.auth.signInWithPassword({email,password});
  if(error||!data?.user)return $("admin-login-error").textContent="Connexion impossible. Vérifiez l'e-mail et le mot de passe.";

  /* Le rôle vient toujours de la base de données, jamais du navigateur. */
  const {data:profile}=await sb.from("profiles").select("nickname,role").eq("id",data.user.id).maybeSingle();
  if(profile?.role!=="admin"){
    await sb.auth.signOut();
    currentUser=null;currentProfile=null;
    refreshAll();
    return $("admin-login-error").textContent="Ce compte n'a pas les droits d'administration.";
  }

  currentUser=data.user;
  currentProfile=profile;
  $("admin-password").value="";
  $("admin-dialog").close();
  refreshAll();
  toast("Connecté en tant qu'administrateur.");
});

/* ---- Contact et signalement de bug ---- */
function githubLink(url){return /^https:\/\/github\.com\//.test(url||"")?` · <a href="${esc(url)}" target="_blank" rel="noopener">Voir sur GitHub</a>`:""}

async function refreshReplies(){
  const box=$("my-messages"),link=$("contact-open");
  let list=[];
  if(sb&&isMember()){const {data}=await sb.rpc("my_messages");list=data||[]}
  const unread=list.filter(m=>m.reply&&!m.seen).length;
  link.textContent=unread?`Contact / Signaler un bug (${unread} réponse${unread>1?"s":""})`:"Contact / Signaler un bug";
  box.innerHTML=list.length?'<h3 style="font-size:14px;margin:18px 0 6px">Mes messages</h3>'+list.map(m=>
    `<div style="border-top:1px solid var(--line);padding:8px 0;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.body)}${githubLink(m.github_url)}`
    +(m.reply?`<div style="background:var(--blue-light);border-radius:8px;padding:8px;margin-top:6px"><strong>Réponse :</strong> ${esc(m.reply)}</div>`:"")+`</div>`
  ).join(""):"";
  return unread;
}
sessionReady.then(refreshReplies);

function toggleBugWarning(){$("contact-public").classList.toggle("hidden",$("contact-kind").value!=="bug")}
$("contact-kind").addEventListener("change",toggleBugWarning);
$("contact-open").addEventListener("click",async()=>{
  if(!requireConfig())return;
  $("contact-error").textContent="";
  toggleBugWarning();
  $("contact-dialog").showModal();
  if(await refreshReplies())await sb.rpc("mark_replies_seen");
});
$("contact-close").addEventListener("click",()=>{$("contact-dialog").close();refreshReplies()});
$("contact-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!requireConfig())return;
  $("contact-error").textContent="";
  const body=$("contact-body").value.trim(),kind=$("contact-kind").value;
  if(!body)return $("contact-error").textContent="Écrivez votre message.";
  const button=e.target.querySelector('button[type="submit"]');
  button.disabled=true;
  try{
    /* La fonction serveur demande une session, même vide. */
    if(!await discardStaleSession()){
      const {error}=await sb.auth.signInAnonymously();
      if(error)return $("contact-error").textContent="Envoi impossible pour le moment.";
    }
    const {data,error}=await sb.functions.invoke("join-community",{body:{action:"message",kind,body,replyTo:$("contact-reply").value.trim()}});
    if(error||!data?.ok){
      let serverMessage=data?.error;
      if(!serverMessage&&error?.context&&typeof error.context.clone==="function"){
        try{serverMessage=(await error.context.clone().json())?.error}catch(_){}
      }
      return $("contact-error").textContent=serverMessage||"Envoi impossible. Réessayez dans un instant.";
    }
    e.target.reset();
    $("contact-dialog").close();
    toast(data.githubUrl?"Bug envoyé et publié sur GitHub, merci !":"Message envoyé, merci !");
    refreshReplies();
  }finally{
    button.disabled=false;
  }
});
