/* Brain Not Found : module Règlement (articles, commentaires, sondages, liste des membres). */
let articleCache = [];

function dateLabel(value){return new Date(value).toLocaleDateString("fr-FR",{day:"2-digit",month:"short"})}
function renderAdminTools(){$("admin-poll-link").classList.toggle("hidden",!isAdmin())}
/* Pseudonyme d'un commentaire : lien vers le profil public (identifiant dans la partie #). */
function authorHTML(c){
  const name=esc(c.author_name);
  if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.author_id||""))return `<a class="comment-author" href="profil.html#${esc(c.author_id)}">${name}</a>`;
  return `<span class="comment-author">${name}</span>`;
}

async function loadArticles(){
  if(!sb){$("articles").innerHTML='<div class="panel"><strong>Configuration nécessaire</strong><p class="muted">Suivez le guide README pour connecter Supabase. Les articles apparaîtront ici ensuite.</p></div>';return}
  const {data,error}=await sb.from("articles").select("id,number,title,body").order("number");
  if(error){$("articles").innerHTML=`<p class="error">${esc(error.message)}</p>`;return}
  articleCache=data||[];
  $("toc").innerHTML=articleCache.map(a=>`<a href="#article-${a.id}">${esc(a.number)}. ${esc(a.title)}</a>`).join("")||'<p class="muted">Aucun article publié.</p>';
  const {data:comments}=await sb.from("comments").select("id,article_id,author_id,author_name,body,created_at,parent_id").order("created_at");
  const all=comments||[];
  $("articles").innerHTML=articleCache.map(a=>{
    const roots=all.filter(c=>c.article_id===a.id&&!c.parent_id);
    return `<article class="article-card" id="article-${a.id}"><div class="article-layout"><div><div class="article-number">ARTICLE ${esc(a.number)}</div><h2>${esc(a.title)}</h2><div class="article-body">${esc(a.body)}</div>${isAdmin()?`<details class="admin-form"><summary class="text-button">Modifier cet article</summary><label>Titre</label><input id="title-${a.id}" value="${esc(a.title)}"><label>Texte</label><textarea id="body-${a.id}" rows="4">${esc(a.body)}</textarea><button class="button button-primary small-button" onclick="saveArticle('${a.id}')">Enregistrer</button></details>`:""}</div><aside class="comment-rail"><div class="comment-head"><span>COMMENTAIRES</span><span class="comment-count">${roots.length}</span></div><div>${roots.map(c=>commentHTML(c,all)).join("")||'<p class="empty">Aucun commentaire pour le moment.</p>'}</div>${isMember()?`<form class="comment-form" onsubmit="addComment(event,'${a.id}')"><textarea id="new-comment-${a.id}" rows="2" maxlength="2000" required placeholder="Votre remarque sur cet article…"></textarea><button class="button button-primary small-button">Commenter</button></form>`:'<p class="muted">Connectez-vous pour commenter.</p>'}</aside></div></article>`;
  }).join("");
}
function commentHTML(c,all){
  const replies=all.filter(r=>r.parent_id===c.id);
  return `<div class="comment"><div>${authorHTML(c)}<span class="comment-date">${dateLabel(c.created_at)}</span></div><div class="comment-text">${esc(c.body)}</div>${isMember()?`<div class="comment-actions"><button class="text-button" onclick="showReply('${c.id}')">Répondre</button>${isAdmin()?`<button class="text-button" onclick="deleteComment('${c.id}')">Supprimer</button>`:""}</div><form id="reply-form-${c.id}" class="comment-form hidden" onsubmit="addReply(event,'${c.article_id}','${c.id}')"><textarea id="reply-text-${c.id}" rows="2" maxlength="2000" required placeholder="Votre réponse…"></textarea><button class="button button-primary small-button">Envoyer</button></form>`:""}${replies.map(r=>`<div class="reply"><div>${authorHTML(r)}</div><div class="comment-text">${esc(r.body)}</div>${isAdmin()?`<button class="text-button" onclick="deleteComment('${r.id}')">Supprimer</button>`:""}</div>`).join("")}</div>`;
}
window.showReply=id=>$(`reply-form-${id}`).classList.toggle("hidden");
window.addComment=async(e,articleId)=>{e.preventDefault();if(!ensureUser())return;const body=$(`new-comment-${articleId}`).value.trim();if(!body)return;const {error}=await sb.from("comments").insert({article_id:articleId,author_id:currentUser.id,author_name:currentProfile.nickname,body});if(error)toast(error.message);else{toast("Commentaire publié.");loadArticles()}};
window.addReply=async(e,articleId,parentId)=>{e.preventDefault();if(!ensureUser())return;const body=$(`reply-text-${parentId}`).value.trim();if(!body)return;const {error}=await sb.from("comments").insert({article_id:articleId,parent_id:parentId,author_id:currentUser.id,author_name:currentProfile.nickname,body});if(error)toast(error.message);else{toast("Réponse publiée.");loadArticles()}};
window.deleteComment=async(id)=>{if(!isAdmin()||!confirm("Supprimer ce commentaire ?"))return;const {error}=await sb.from("comments").delete().eq("id",id);if(error)toast(error.message);else{toast("Commentaire supprimé.");loadArticles()}};
window.saveArticle=async(id)=>{if(!isAdmin())return;const title=$(`title-${id}`).value.trim(),body=$(`body-${id}`).value.trim();const {error}=await sb.from("articles").update({title,body}).eq("id",id);if(error)toast(error.message);else{toast("Article mis à jour.");loadArticles()}};

/* ---- Sondages ----
   Les résultats détaillés ne sont renvoyés par le serveur (fonction poll_overview) que si le réglage du sondage
   le permet : l'interface ne fait qu'afficher ce qu'elle reçoit. Le vote passe par la fonction cast_vote, qui
   garantit un seul vote par personne ; tant que le sondage est ouvert, un nouveau vote remplace l'ancien.
   Un sondage est "ouvert" s'il est actif ET que sa date de fin (facultative) n'est pas passée : le serveur applique
   la même règle. La création et la modification se font dans l'onglet "Sondages" du panel d'administration. */
const RESULTS_MODES={
  after_vote:"Résultats visibles après le vote",
  after_close:"Résultats masqués jusqu'à la clôture",
  always:"Résultats toujours visibles"
};
const POLL_FILTERS=[["all","Tous"],["running","En cours"],["ended","Terminés"],["mine","Mes participations"]];
let pollCache=[];
let overviewCache={};
let pollFilter="all";
let justVoted=null; /* sondage à animer après un vote */

function pollEnded(p){return !!p.ends_at&&new Date(p.ends_at).getTime()<=Date.now()}
function pollOpen(p){return p.active&&!pollEnded(p)}
function pollSoon(p){return pollOpen(p)&&!!p.ends_at&&new Date(p.ends_at).getTime()-Date.now()<48*3600*1000}
function pollDateTime(value){return new Date(value).toLocaleString("fr-FR",{day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"})}
function myOption(id){const o=overviewCache[id];return(o&&o.my_option!==null&&o.my_option!==undefined)?o.my_option:null}

function pollErrorHTML(message){
  return `<p class="error">${esc(message)}</p><button class="button small-button" type="button" onclick="loadPolls()">Réessayer</button>`;
}

async function loadPolls(){
  if(!sb){$("polls").innerHTML='<p class="muted">Les votes apparaîtront après configuration.</p>';return}
  const [pollsRes,overviewRes]=await Promise.all([
    sb.from("polls").select("id,question,description,options,active,draft,ends_at,created_at,results_mode").order("created_at",{ascending:false}),
    sb.rpc("poll_overview")
  ]);
  if(pollsRes.error||overviewRes.error){
    $("poll-filters").innerHTML="";
    $("polls").innerHTML=pollErrorHTML("Impossible de charger les votes pour le moment. Vérifiez votre connexion, puis réessayez.");
    return;
  }
  pollCache=(pollsRes.data||[]).filter(p=>!p.draft); /* les brouillons se gèrent dans le panel d'administration */
  overviewCache={};
  (overviewRes.data||[]).forEach(o=>{overviewCache[o.poll_id]=o});
  renderPolls();
}

function renderPolls(){
  const box=$("polls"),bar=$("poll-filters");
  if(!pollCache.length){bar.innerHTML="";box.innerHTML='<p class="muted">Aucun vote proposé pour le moment.</p>';return}
  const filters=POLL_FILTERS.filter(([k])=>k!=="mine"||isMember());
  if(!filters.some(([k])=>k===pollFilter))pollFilter="all";
  bar.innerHTML=filters.map(([k,label])=>`<button type="button" class="poll-filter ${k===pollFilter?"active":""}" data-filter="${k}">${esc(label)}</button>`).join("");
  /* Les sondages ouverts d'abord, puis les plus récents. */
  let list=pollCache.slice().sort((a,b)=>(Number(pollOpen(b))-Number(pollOpen(a)))||(new Date(b.created_at)-new Date(a.created_at)));
  if(pollFilter==="running")list=list.filter(pollOpen);
  else if(pollFilter==="ended")list=list.filter(p=>!pollOpen(p));
  else if(pollFilter==="mine")list=list.filter(p=>myOption(p.id)!==null);
  box.innerHTML=list.map(pollCardHTML).join("")||'<p class="muted">Aucun sondage dans cette catégorie.</p>';
  justVoted=null;
}

function pollCardHTML(p){
  const o=overviewCache[p.id]||{};
  const total=o.total||0;
  const members=o.members||0;
  const counts=Array.isArray(o.counts)?o.counts:null;
  const mine=myOption(p.id);
  const voted=mine!==null;
  const open=pollOpen(p);
  const mode=RESULTS_MODES[p.results_mode]?p.results_mode:"after_vote";
  const top=counts?Math.max(...counts,0):0;

  const options=p.options.map((opt,i)=>{
    const count=counts?(counts[i]||0):0;
    const pct=total?Math.round(count/total*100):0;
    const leading=counts&&total>0&&count===top&&top>0;
    const results=counts?`<span class="poll-results"><span style="width:${total?count/total*100:0}%"></span></span><span class="poll-score">${count} · ${pct} %</span>`:"";
    return `<label class="poll-option ${leading?"leading":""}"><input type="radio" name="poll-${p.id}" value="${i}" ${mine===i?"checked":""} ${!isMember()||!open?"disabled":""}><span>${esc(opt)}</span>${results}</label>`;
  }).join("");

  const pills=[];
  if(!open)pills.push('<span class="poll-pill closed">Clos</span>');
  else if(pollSoon(p))pills.push('<span class="poll-pill soon">Se termine bientôt</span>');
  else pills.push('<span class="poll-pill open">Ouvert</span>');
  if(voted)pills.push('<span class="poll-pill voted">Vous avez voté</span>');

  const description=p.description?`<p class="poll-description">${esc(p.description)}</p>`:"";
  const participation=`${total} participant(s)`+(members>0?` sur ${members} membre(s) · ${Math.round(total/members*100)} %`:"");
  const endLine=p.ends_at?` · ${open?"Se termine le ":"Clos le "}${esc(pollDateTime(p.ends_at))}`:"";
  const hint=counts?"":`<div class="poll-meta">${mode==="after_close"?"Les résultats seront dévoilés à la clôture du vote.":"Les résultats seront visibles après votre vote."}</div>`;
  const voteButton=isMember()&&open?`<button class="button button-primary small-button poll-vote-button" onclick="castVote('${p.id}',this)">${voted?"Modifier mon vote":"Voter"}</button>`:"";
  const adminTools=isAdmin()
    ? `<div class="poll-admin"><button class="text-button" onclick="togglePoll('${p.id}',${!p.active})">${p.active?"Clôturer":"Rouvrir"} le vote</button> <select class="poll-mode" style="margin-left:8px;font-size:11px" aria-label="Affichage des résultats" onchange="setResultsMode('${p.id}',this.value)">${Object.entries(RESULTS_MODES).map(([k,label])=>`<option value="${k}" ${k===mode?"selected":""}>${esc(label)}</option>`).join("")}</select></div>`
    : "";
  const state=open?(pollSoon(p)?"soon":"open"):"closed";
  return `<div class="poll poll-card state-${state} ${justVoted===p.id?"poll-pop":""}"><div class="poll-head">${pills.join("")}</div><h3>${esc(p.question)}</h3>${description}${options}${voteButton}<div class="poll-meta">${esc(participation)}${endLine}</div>${hint}${adminTools}</div>`;
}

$("poll-filters").addEventListener("click",e=>{
  const button=e.target.closest("button[data-filter]");
  if(!button)return;
  pollFilter=button.dataset.filter;
  renderPolls();
});

function voteErrorMessage(error){
  if(!error.code&&/fetch|network|load failed/i.test(error.message||""))return "Connexion impossible : vérifiez votre réseau, puis réessayez.";
  return error.message||"Le vote n'a pas pu être enregistré.";
}

window.castVote=async(id,button)=>{
  if(!ensureUser())return;
  const selected=document.querySelector(`input[name="poll-${id}"]:checked`);
  if(!selected)return toast("Choisissez une réponse.");
  const index=Number(selected.value);
  const previous=myOption(id);
  if(previous===index)return toast("C'est déjà votre choix.");
  const poll=pollCache.find(x=>x.id===id);
  const label=poll?poll.options[index]:"ce choix";
  const message=previous!==null
    ? `Changer votre vote pour « ${label} » ?\n\nVotre choix précédent sera remplacé.`
    : `Confirmer votre vote pour « ${label} » ?`;
  if(!confirm(message))return;
  if(button)button.disabled=true;
  try{
    const {error}=await sb.rpc("cast_vote",{p_poll_id:id,p_option:index});
    if(error){
      toast(voteErrorMessage(error));
      if(error.code)await loadPolls(); /* le sondage a changé (clos, supprimé) : on rafraîchit */
      return;
    }
    toast(previous!==null?"Vote modifié.":"Vote enregistré.");
    justVoted=id;
    await loadPolls();
  }finally{
    if(button)button.disabled=false;
  }
};
window.togglePoll=async(id,active)=>{
  if(!isAdmin())return;
  const p=pollCache.find(x=>x.id===id);
  if(!active&&!confirm("Clôturer ce vote ?\n\nLes membres ne pourront plus voter et les résultats seront dévoilés."))return;
  if(active&&p&&pollEnded(p))return toast("La date de fin est dépassée : modifiez-la d'abord dans le panel d'administration (onglet Sondages).");
  const {error}=await sb.from("polls").update({active}).eq("id",id);
  if(error)toast(error.message);else loadPolls();
};
window.setResultsMode=async(id,value)=>{
  if(!isAdmin())return;
  if(!RESULTS_MODES[value])return;
  const {error}=await sb.from("polls").update({results_mode:value}).eq("id",id);
  if(error)toast(error.message);else{toast("Affichage des résultats modifié.");loadPolls()}
};

/* Redessine la page après une connexion ou une déconnexion (appelé par common.js). */
window.pageRefresh=()=>{renderAdminTools();loadArticles();loadPolls()};
sessionReady.then(()=>window.pageRefresh());
