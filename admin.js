/* Brain Not Found : panel d'administration (étape A : statistiques et liste des membres).
   Les données ne sont lisibles que par un administrateur : c'est le serveur qui l'impose.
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
    sb.from("profiles").select("id,nickname,role,created_at").order("created_at",{ascending:false}),
    sb.from("comments").select("id,article_id,author_id,created_at"),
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
  const recent=d.comments.filter(c=>new Date(c.created_at).getTime()>=weekAgo).length;
  const open=d.polls.filter(p=>p.active).length;
  const cards=[
    [d.profiles.length,"Profils inscrits"],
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

function renderMembers(){
  const d=adminData;
  const query=$("member-search").value.trim().toLowerCase();
  const commentsBy={},votesBy={};
  d.comments.forEach(c=>{commentsBy[c.author_id]=(commentsBy[c.author_id]||0)+1});
  d.votes.forEach(v=>{votesBy[v.user_id]=(votesBy[v.user_id]||0)+1});
  const rows=d.profiles.filter(p=>!query||String(p.nickname).toLowerCase().includes(query));
  $("members-count").textContent=`${rows.length} / ${d.profiles.length} profil(s)`;
  $("members-list").innerHTML=rows.map(p=>`<div class="member-row"><span class="member-name">${esc(p.nickname)}${p.role==="admin"?' <span class="role-tag">Admin</span>':""}<span class="member-meta"> · ${commentsBy[p.id]||0} commentaire(s) · ${votesBy[p.id]||0} vote(s)</span></span><span class="member-date">${frDate(p.created_at)}</span></div>`).join("")||'<p class="muted">Aucun résultat.</p>';
}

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
