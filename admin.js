/* Brain Not Found : panel d'administration (étape B : statistiques et gestion des membres).
   Les données et les actions ne sont permises qu'à un administrateur : c'est le serveur qui l'impose.
   Note : une requête renvoie au plus 1000 lignes ; c'est largement suffisant pour une petite communauté. */
let adminData = null;

function showTab(name){
  ["stats","members"].forEach(t=>{
    $("panel-"+t).classList.toggle("hidden",t!==name);
    $("tab-"+t).classList.toggle("active",t===name);
  });
}

function frDate(value){return new Date(value).toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"})}

async function loadAdminData(){
  $("stats-error").textContent="";
  const [profiles,comments,votes,polls,articles]=await Promise.all([
    sb.from("profiles").select("id,nickname,role,created_at,verified").order("created_at",{ascending:false}),
    sb.from("comments").select("id,article_id,author_id,parent_id,created_at"),
    sb.from("poll_responses").select("poll_id,user_id"),
    sb.from("polls").select("id,active"),
    sb.from("articles").select("id,number,title").order("number")
  ]);
  const failed=[profiles,comments,votes,polls,articles].find(r=>r.error);
  if(failed){$("stats-error").textContent="Impossible de charger les données : "+failed.error.message;return}
  adminData={
    profiles:profiles.data||[],
    comments:comments.data||[],
    votes:votes.data||[],
    polls:polls.data||[],
    articles:articles.data||[]
  };
  renderStats();
  renderMembers();
}

function renderStats(){
  const d=adminData;
  const weekAgo=Date.now()-7*24*3600*1000;
  const admins=d.profiles.filter(p=>p.role==="admin").length;
  const verified=d.profiles.filter(p=>p.verified).length;
  const recent=d.comments.filter(c=>new Date(c.created_at).getTime()>=weekAgo).length;
  const open=d.polls.filter(p=>p.active).length;
  const cards=[
    [d.profiles.length,"Profils inscrits"],
    [verified,"Profils vérifiés"],
    [admins,"Administrateurs"],
    [d.comments.length,"Commentaires"],
    [recent,"Commentaires (7 derniers jours)"],
    [open,"Sondages ouverts"],
    [d.polls.length-open,"Sondages clos"],
    [d.votes.length,"Votes enregistrés"]
  ];
  $("stat-cards").innerHTML=cards.map(([value,label])=>`<div class="stat-card"><div class="stat-value">${value}</div><div class="stat-label">${esc(label)}</div></div>`).join("");
  $("stat-articles").innerHTML=d.articles.map(a=>{
    const count=d.comments.filter(c=>c.article_id===a.id).length;
    return `<div class="member-row"><span class="member-name">${esc(a.number)}. ${esc(a.title)}</span><span class="member-date">${count} commentaire(s)</span></div>`;
  }).join("")||'<p class="muted">Aucun article.</p>';
}

function memberCard(p,commentsBy,votesBy){
  const isSelf=!!currentUser&&p.id===currentUser.id;
  const isAdminProfile=p.role==="admin";
  const tags=(isAdminProfile?' <span class="role-tag">Admin</span>':"")+(p.verified?' <span class="verified-tag">Vérifié</span>':"")+(isSelf?' <span class="role-tag">Vous</span>':"");
  const actions=[
    `<button class="text-button" type="button" data-action="rename" data-id="${p.id}">Renommer</button>`,
    `<button class="text-button" type="button" data-action="verify" data-id="${p.id}">${p.verified?"Retirer « vérifié »":"Marquer vérifié"}</button>`,
    isSelf?"":`<button class="text-button" type="button" data-action="role" data-id="${p.id}">${isAdminProfile?"Rétrograder":"Promouvoir admin"}</button>`,
    (isSelf||isAdminProfile)?"":`<button class="text-button danger" type="button" data-action="delete" data-id="${p.id}">Supprimer</button>`
  ].join("");
  return `<div class="member-card"><div class="member-row"><span class="member-name">${esc(p.nickname)}${tags}<span class="member-meta"> · ${commentsBy[p.id]||0} commentaire(s) · ${votesBy[p.id]||0} vote(s)</span></span><span class="member-date">${frDate(p.created_at)}</span></div><div class="member-actions">${actions}</div></div>`;
}

function renderMembers(){
  const d=adminData;
  const query=$("member-search").value.trim().toLowerCase();
  const commentsBy={},votesBy={};
  d.comments.forEach(c=>{commentsBy[c.author_id]=(commentsBy[c.author_id]||0)+1});
  d.votes.forEach(v=>{votesBy[v.user_id]=(votesBy[v.user_id]||0)+1});
  const rows=d.profiles.filter(p=>!query||String(p.nickname).toLowerCase().includes(query));
  $("members-count").textContent=`${rows.length} / ${d.profiles.length} profil(s)`;
  $("members-list").innerHTML=rows.map(p=>memberCard(p,commentsBy,votesBy)).join("")||'<p class="muted">Aucun résultat.</p>';
}

/* ---- Actions sur un membre ---- */
async function renameMember(p){
  const input=prompt(`Nouveau pseudonyme pour « ${p.nickname} » (2 à 32 caractères) :`,p.nickname);
  if(input===null)return;
  const nickname=input.trim();
  if(nickname===p.nickname)return;
  if(nickname.length<2||nickname.length>32||/[<>]/.test(nickname))return toast("Pseudonyme invalide (2 à 32 caractères, sans < ni >).");
  const {error}=await sb.from("profiles").update({nickname}).eq("id",p.id);
  if(error)return toast(error.code==="23505"?"Ce pseudonyme est déjà pris.":error.message);
  toast("Pseudonyme modifié. Les anciens commentaires gardent l'ancien nom.");
  await loadAdminData();
}

async function toggleVerified(p){
  const verified=!p.verified;
  const {error}=await sb.from("profiles").update({verified,verified_at:verified?new Date().toISOString():null}).eq("id",p.id);
  if(error)return toast(error.message);
  toast(verified?"Profil marqué comme vérifié.":"Mention « vérifié » retirée.");
  await loadAdminData();
}

async function toggleRole(p){
  const toAdmin=p.role!=="admin";
  const message=toAdmin
    ? `Donner les droits d'administration à « ${p.nickname} » ?\n\nCette personne pourra modifier le règlement, supprimer des commentaires, gérer les sondages et les membres.`
    : `Retirer les droits d'administration à « ${p.nickname} » ?`;
  if(!confirm(message))return;
  const {error}=await sb.from("profiles").update({role:toAdmin?"admin":"member"}).eq("id",p.id);
  if(error)return toast(error.message);
  toast(toAdmin?"Droits d'administration accordés.":"Droits d'administration retirés.");
  await loadAdminData();
}

async function deleteMember(p){
  const d=adminData;
  /* Supprimer un membre efface ses commentaires, et aussi les réponses d'autres membres rattachées à ces commentaires. */
  const own=d.comments.filter(c=>c.author_id===p.id);
  const doomed=new Set(own.map(c=>c.id));
  let grew=true;
  while(grew){
    grew=false;
    d.comments.forEach(c=>{if(c.parent_id&&doomed.has(c.parent_id)&&!doomed.has(c.id)){doomed.add(c.id);grew=true}});
  }
  const others=doomed.size-own.length;
  const votes=d.votes.filter(v=>v.user_id===p.id).length;
  const typed=prompt(
    `Supprimer définitivement « ${p.nickname} » ?\n\nCela efface aussi :\n- ${own.length} commentaire(s) écrit(s) par ce membre`
    +(others?`, ainsi que ${others} réponse(s) d'autres membres rattachées à ses commentaires`:"")
    +`\n- ${votes} vote(s)\n\nCette action est irréversible. Pour confirmer, retapez son pseudonyme :`
  );
  if(typed===null)return;
  if(typed.trim().toLowerCase()!==String(p.nickname).toLowerCase())return toast("Pseudonyme incorrect : suppression annulée.");
  const {error}=await sb.rpc("admin_delete_member",{p_id:p.id});
  if(error)return toast(error.message);
  toast("Membre supprimé.");
  await loadAdminData();
}

$("members-list").addEventListener("click",e=>{
  const button=e.target.closest("button[data-action]");
  if(!button||!isAdmin()||!adminData)return;
  const p=adminData.profiles.find(x=>x.id===button.dataset.id);
  if(!p)return;
  const action=button.dataset.action;
  if(action==="rename")renameMember(p);
  else if(action==="verify")toggleVerified(p);
  else if(action==="role")toggleRole(p);
  else if(action==="delete")deleteMember(p);
});

$("purge-sessions").addEventListener("click",async()=>{
  if(!isAdmin())return;
  if(!confirm("Supprimer les sessions anonymes vides (sans profil) vieilles de plus d'un jour ?\n\nCela ne touche aucun membre."))return;
  const {data,error}=await sb.rpc("admin_purge_empty_sessions");
  if(error)return toast(error.message);
  toast(`${data} session(s) vide(s) supprimée(s).`);
});

$("tab-stats").addEventListener("click",()=>showTab("stats"));
$("tab-members").addEventListener("click",()=>showTab("members"));
$("refresh").addEventListener("click",()=>{if(isAdmin())loadAdminData()});
$("member-search").addEventListener("input",()=>{if(adminData)renderMembers()});

/* Appelé par common.js après une connexion ou une déconnexion. */
window.pageRefresh=()=>{
  const ok=isAdmin();
  $("admin-gate").classList.toggle("hidden",ok);
  $("admin-app").classList.toggle("hidden",!ok);
  if(ok){loadAdminData()}
  else{
    adminData=null;
    $("admin-gate-text").textContent="Cette page est réservée aux administrateurs. Connectez-vous avec « Accès admin » en bas de page.";
  }
};
sessionReady.then(()=>window.pageRefresh());
