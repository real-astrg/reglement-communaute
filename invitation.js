/* Brain Not Found : page d'invitation (lien personnel à usage unique).
   Le secret du lien est dans la partie # de l'adresse : il n'est jamais envoyé au serveur du site.
   Il est transmis à la fonction serveur join-community (action "redeem") qui crée le compte. */
const TOKEN_RE=/^[0-9a-f]{64}$/;
let inviteToken="";
let inviteIsReset=false;
let inviteNickname="";

function showInvite(id){
  ["invite-loading","invite-invalid","invite-form-box","invite-done"].forEach(x=>$(x).classList.toggle("hidden",x!==id));
}

async function initInvitation(){
  inviteToken=decodeURIComponent(location.hash.replace(/^#/,"")).trim().toLowerCase();
  if(!TOKEN_RE.test(inviteToken)||!requireConfig()){showInvite("invite-invalid");return}
  const {data,error}=await sb.rpc("invitation_info",{p_token:inviteToken});
  const row=Array.isArray(data)?data[0]:data;
  if(error||!row){showInvite("invite-invalid");return}
  inviteNickname=String(row.nickname||"");
  inviteIsReset=!!row.is_reset;
  document.title="Invitation · Brain Not Found";
  if(inviteIsReset){
    $("invite-eyebrow").textContent="NOUVEAU MOT DE PASSE";
    $("invite-title").textContent="Bonjour "+inviteNickname;
    $("invite-intro").textContent="Choisissez un nouveau mot de passe pour votre compte. Vos commentaires et vos votes sont conservés.";
  }else{
    $("invite-eyebrow").textContent="INVITATION";
    $("invite-title").textContent="Bienvenue, "+inviteNickname;
    $("invite-intro").textContent="Un administrateur vous a invité·e à rejoindre la communauté avec le pseudonyme « "+inviteNickname+" ». Choisissez votre mot de passe personnel pour créer votre compte.";
  }
  showInvite("invite-form-box");
}

async function serverMessage(error,data){
  let message=data?.error;
  if(!message&&error?.context&&typeof error.context.clone==="function"){
    try{message=(await error.context.clone().json())?.error}catch(_){}
  }
  return message;
}

$("invite-password-form").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!requireConfig())return;
  const fail=text=>{$("invite-error").textContent=text};
  fail("");
  const password=$("invite-pw").value,confirmation=$("invite-pw2").value;
  if(password.length<8)return fail("Le mot de passe doit contenir au moins 8 caractères.");
  if(password!==confirmation)return fail("Les deux mots de passe ne correspondent pas.");

  const button=$("invite-submit");
  button.disabled=true;
  try{
    /* On repart d'une session neuve, pour ne jamais mélanger ce lien avec le compte de quelqu'un d'autre. */
    await sb.auth.signOut();
    currentUser=null;currentProfile=null;
    const {error:anonError}=await sb.auth.signInAnonymously();
    if(anonError)return fail(anonError.message);

    const {data,error}=await sb.functions.invoke("join-community",{body:{action:"redeem",token:inviteToken,password}});
    if(error||!data?.ok){
      const message=await serverMessage(error,data);
      await sb.auth.signOut();
      refreshAll();
      return fail(message||"Impossible de valider cette invitation. Réessayez ou demandez un nouveau lien.");
    }

    /* Le compte a été préparé côté serveur : on ouvre une session avec le mot de passe choisi. */
    const {data:fresh,error:freshError}=data.email
      ? await sb.auth.signInWithPassword({email:data.email,password})
      : {data:null,error:new Error("no-email")};
    if(freshError||!fresh?.user){
      await sb.auth.signOut();
      refreshAll();
      $("invite-done-title").textContent=inviteIsReset?"Mot de passe mis à jour":"Compte créé";
      $("invite-done-text").textContent="Connectez-vous maintenant avec le bouton « Espace membre », onglet « J'ai déjà un compte » : pseudonyme « "+(data.nickname||inviteNickname)+" » et le mot de passe que vous venez de choisir.";
      showInvite("invite-done");
      return;
    }
    currentUser=fresh.user;
    const {data:profile}=await sb.from("profiles").select("nickname,role").eq("id",fresh.user.id).maybeSingle();
    currentProfile=profile||{nickname:data.nickname,role:"member"};
    refreshAll();
    $("invite-done-title").textContent=inviteIsReset?"Mot de passe mis à jour":"Bienvenue, "+currentProfile.nickname+" !";
    $("invite-done-text").textContent=inviteIsReset
      ? "Vous êtes connecté·e. Utilisez ce nouveau mot de passe lors de vos prochaines connexions."
      : "Votre compte est créé et vérifié, et vous êtes connecté·e. Retenez votre mot de passe : il servira à vos prochaines connexions.";
    $("invite-pw").value="";$("invite-pw2").value="";
    /* On efface le secret de la barre d'adresse : le lien ne sert qu'une fois, autant ne pas le laisser dans l'historique. */
    history.replaceState(null,"",location.pathname+location.search);
    showInvite("invite-done");
  }finally{
    button.disabled=false;
  }
});

initInvitation();
