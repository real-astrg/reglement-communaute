/* Brain Not Found : page de profil public.
   N'affiche que : pseudonyme, mention "vérifié" et date d'arrivée.
   L'identifiant du profil est dans la partie # de l'adresse : profil.html#<identifiant>.
   Les données viennent de la fonction SQL public_profile, qui ne renvoie jamais le rôle,
   ni les mutes, ni les notes. */
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function setProfileMessage(text){
  $("profile-status").textContent=text;
  $("profile-status").classList.remove("hidden");
  $("profile-content").classList.add("hidden");
}

async function loadProfile(){
  const id=decodeURIComponent(location.hash.replace(/^#/,"")).trim();
  if(!UUID_RE.test(id)){setProfileMessage("Profil introuvable.");return}
  if(!requireConfig()){setProfileMessage("Le site n'est pas configuré.");return}
  setProfileMessage("Chargement…");
  const {data,error}=await sb.rpc("public_profile",{p_id:id});
  if(error){setProfileMessage("Impossible de charger ce profil pour le moment.");return}
  const row=Array.isArray(data)?data[0]:data;
  if(!row){setProfileMessage("Profil introuvable.");return}

  const name=String(row.nickname||"");
  document.title=name+" · Brain Not Found";
  $("profile-avatar").textContent=name.trim().charAt(0).toUpperCase()||"?";
  $("profile-name").textContent=name;
  $("profile-badge-line").classList.toggle("hidden",!row.verified);
  const date=row.joined_at?new Date(row.joined_at).toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric"}):"";
  $("profile-since").textContent=date?"Membre depuis le "+date:"";
  $("profile-status").classList.add("hidden");
  $("profile-content").classList.remove("hidden");
}

window.addEventListener("hashchange",loadProfile);
loadProfile();
