(() => {
  const cfg = window.VELORA_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const client = window.supabase?.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  let currentUser = null, isAdmin = false, otpChannel = "email", otpDestination = "", movies = [], selectedMovie = null;
  const money = n => `₹${Number(n).toLocaleString("en-IN")}`;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function toast(msg){const t=$("toast");t.textContent=msg;t.style.display="block";clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.style.display="none",3200)}
  function requireClient(){if(!client){toast("Supabase config load nahi hua. config.js check karein.");return false}return true}
  function showView(name){document.querySelectorAll(".view").forEach(v=>v.classList.add("hidden"));$(name+"View")?.classList.remove("hidden");document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.view===name));if(name==="favorites")loadFavorites();if(name==="premium")loadMembership();if(name==="admin"&&isAdmin)loadAdmin()}
  async function sessionRefresh(){
    if(!requireClient())return;
    try {
      const {data:{session},error:sessionError}=await client.auth.getSession();
      if(sessionError) throw sessionError;
      currentUser=session?.user||null;
      isAdmin=false;
      // Admin status is read only from the protected database profile, never from user input.
      if(currentUser){
        const {data,error}=await client.from("profiles").select("role").eq("id",currentUser.id).maybeSingle();
        if(error) console.error("Profile role lookup failed:",error.message);
        isAdmin=!error && data?.role==="admin";
      }
      $("adminNav").classList.toggle("hidden",!isAdmin);
      const accountLabel=currentUser?.email||currentUser?.phone||"Account";
      $("accountArea").innerHTML=currentUser?`<span class="tiny">${esc(accountLabel)}</span> <button class="outline" id="logoutBtn">Logout</button>`:`<button class="outline" id="openAuth">Login</button>`;
    } catch(error) {
      console.error("Session refresh failed:",error);
      toast("Login status load nahi hua. Page refresh karein.");
      return;
    }
    $("openAuth")?.addEventListener("click",()=> $("authDialog").showModal());
    $("logoutBtn")?.addEventListener("click",async()=>{await client.auth.signOut();toast("Logged out");await sessionRefresh();showView("catalogue")});
    await loadMovies();
  }
  function movieCard(m){return `<article class="movie-card" data-movie="${m.id}"><img class="poster" src="${esc(m.poster_url||"")}" alt="${esc(m.title)}" loading="lazy"><div class="movie-meta"><h3>${esc(m.title)}</h3><div class="tiny muted">${esc(m.release_year||"")} · ${esc(m.genre||"")}</div>${m.is_premium?'<span class="pill">PREMIUM</span>':''}</div></article>`}
  function bindMovieCards(root){root.querySelectorAll("[data-movie]").forEach(el=>el.addEventListener("click",()=>openMovie(el.dataset.movie)))}
  async function loadMovies(){
    const {data,error}=await client.from("movies").select("*").eq("is_visible",true).order("is_featured",{ascending:false}).order("created_at",{ascending:false});
    if(error){$("movieGrid").innerHTML=`<div class="empty">Movies load nahi hue: ${esc(error.message)}</div>`;return}
    movies=data||[];renderMovieGrid($("movieGrid"),movies);
    const genres=[...new Set(movies.map(m=>m.genre).filter(Boolean))].sort();
    $("genreFilter").innerHTML='<option value="">All genres</option>'+genres.map(g=>`<option>${esc(g)}</option>`).join("");
  }
  function renderMovieGrid(el,list){el.innerHTML=list.length?list.map(movieCard).join(""):'<div class="empty">Abhi koi movie available nahi hai.</div>';bindMovieCards(el)}
  async function openMovie(id){
    const m=movies.find(x=>x.id===id);if(!m)return;selectedMovie=m;
    $("movieDetail").innerHTML=`<img src="${esc(m.poster_url||"")}" alt=""><p class="eyebrow">${m.is_premium?"PREMIUM COLLECTION":"VELORA COLLECTION"}</p><h2>${esc(m.title)}</h2><p class="muted">${esc(m.release_year||"")} · ${esc(m.genre||"")} · ${esc(m.language||"")}</p><p>${esc(m.description||"")}</p><p class="tiny muted">${esc(m.quality||"")} ${m.file_size?"· "+esc(m.file_size):""} ${m.rating?"· ★ "+esc(m.rating):""}</p><div class="actions"><button class="gold-btn" id="downloadMovie">Get download link</button><button class="outline" id="favoriteMovie">♡ Favorite</button></div>`;
    $("movieDialog").showModal();
    $("downloadMovie").onclick=()=>getDownload(m);
    $("favoriteMovie").onclick=()=>toggleFavorite(m.id);
  }
  async function getDownload(m){
    if(!currentUser){toast("Download link ke liye login karein.");$("movieDialog").close();$("authDialog").showModal();return}
    const {data:membership}=await client.from("memberships").select("id").eq("user_id",currentUser.id).eq("status","active").gt("expires_at",new Date().toISOString()).limit(1);
    if(m.is_premium&&!membership?.length){toast("Is movie ke liye active Premium membership chahiye.");showView("premium");$("movieDialog").close();return}
    const {data,error}=await client.from("velora_movie_links").select("download_url").eq("movie_id",m.id).maybeSingle();
    if(error||!data?.download_url){toast("Download link available nahi hai ya access allowed nahi hai.");return}
    window.open(data.download_url,"_blank","noopener,noreferrer");
  }
  async function toggleFavorite(movieId){
    if(!currentUser){toast("Pehle login karein.");return}
    const {data}=await client.from("favorites").select("movie_id").eq("user_id",currentUser.id).eq("movie_id",movieId).maybeSingle();
    if(data){await client.from("favorites").delete().eq("user_id",currentUser.id).eq("movie_id",movieId);toast("Favorite se hata diya")}
    else {const {error}=await client.from("favorites").insert({user_id:currentUser.id,movie_id:movieId});toast(error?error.message:"Favorite mein save ho gaya")}
  }
  async function loadFavorites(){
    if(!currentUser){$("favoriteGrid").innerHTML='<div class="empty">Favorites ke liye login karein.</div>';return}
    const {data,error}=await client.from("favorites").select("movie_id,movies(*)").eq("user_id",currentUser.id);
    if(error){$("favoriteGrid").textContent=error.message;return}
    const list=(data||[]).map(x=>x.movies).filter(Boolean);renderMovieGrid($("favoriteGrid"),list);
  }
  async function loadMembership(){
    if(!currentUser){$("membershipInfo").textContent="Membership dekhne ke liye login karein.";return}
    const {data}=await client.from("memberships").select("*").eq("user_id",currentUser.id).order("created_at",{ascending:false}).limit(1);
    const m=data?.[0];$("membershipInfo").textContent=m?`${m.status.toUpperCase()} · ${m.plan_days} days · Expires: ${new Date(m.expires_at).toLocaleString()}`:"No membership found.";
    const {data:payments}=await client.from("payment_requests").select("plan_days,amount,utr,status,created_at").eq("user_id",currentUser.id).order("created_at",{ascending:false});
    $("myPayments").innerHTML=(payments||[]).map(p=>`<p class="tiny">${p.plan_days} days · ${money(p.amount)} · ${esc(p.status)} · UTR ${esc(p.utr)}</p>`).join("");
  }
  async function submitPayment(e){
    e.preventDefault();if(!currentUser){toast("Payment request se pehle login karein.");$("authDialog").showModal();return}
    const days=Number($("selectedPlan").value),amount=Number($("paymentAmount").value),utr=$("utrInput").value.trim();
    if(![7,30,90].includes(days)||!amount||!utr){toast("Plan aur UTR details check karein.");return}
    const {error}=await client.from("payment_requests").insert({user_id:currentUser.id,plan_days:days,amount,utr,status:"pending",screenshot_url:null});
    if(error){toast("Request submit nahi hui: "+error.message);return}
    $("utrInput").value="";$("paymentForm").classList.add("hidden");toast("Payment request submit ho gayi. Admin verification ka wait karein.");loadMembership();
  }
  async function loadAdmin(){
    if(!isAdmin)return;
    const {data:requests,error}=await client.from("payment_requests").select("*").eq("status","pending").order("created_at",{ascending:true});
    $("adminPayments").innerHTML=error?esc(error.message):(requests?.length?requests.map(r=>`<div class="request-card"><strong>${money(r.amount)} · ${r.plan_days} days</strong><p>User: ${esc(r.user_id)}</p><p>UTR: ${esc(r.utr)}</p><p>Submitted: ${new Date(r.created_at).toLocaleString()}</p><div class="actions"><button class="gold-btn" data-approve="${r.id}">Approve</button><button class="outline danger" data-reject="${r.id}">Reject</button></div></div>`).join(""):'<p class="muted">No pending requests.</p>');
    $("adminPayments").querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>reviewPayment(b.dataset.approve,"approve"));
    $("adminPayments").querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>reviewPayment(b.dataset.reject,"reject"));
    const {data:adminMovies}=await client.from("movies").select("id,title,is_visible").order("created_at",{ascending:false});
    $("adminMovies").innerHTML=(adminMovies||[]).map(m=>`<div class="request-card"><strong>${esc(m.title)}</strong><p>${m.is_visible?"Visible":"Hidden"}</p><div class="actions"><button class="outline" data-toggle="${m.id}" data-visible="${m.is_visible}">${m.is_visible?"Hide":"Show"}</button></div></div>`).join("");
    $("adminMovies").querySelectorAll("[data-toggle]").forEach(b=>b.onclick=async()=>{const {error}=await client.from("movies").update({is_visible:b.dataset.visible!=="true"}).eq("id",b.dataset.toggle);toast(error?error.message:"Catalogue updated");loadAdmin();loadMovies()});
  }
  async function reviewPayment(id,action){
    const rpc=action==="approve"?"velora_admin_approve_payment":"velora_admin_reject_payment";
    const {error}=await client.rpc(rpc,{request_id:id});
    if(error){toast("Action fail hui: "+error.message);return}
    toast(action==="approve"?"Payment approved aur membership activate ho gayi.":"Payment rejected.");loadAdmin();
  }
  async function addMovie(e){
    e.preventDefault();if(!isAdmin)return;
    const file=$("moviePoster").files[0];if(!file){toast("Poster choose karein.");return}
    const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_"),path=`${Date.now()}-${safeName}`;
    const up=await client.storage.from(cfg.posterBucket).upload(path,file,{upsert:false,contentType:file.type});
    if(up.error){toast("Poster upload fail: "+up.error.message);return}
    const {data:pub}=client.storage.from(cfg.posterBucket).getPublicUrl(path);
    const payload={title:$("movieTitle").value.trim(),description:$("movieDescription").value.trim(),release_year:Number($("movieYear").value)||null,genre:$("movieGenre").value.trim(),language:$("movieLanguage").value.trim(),rating:Number($("movieRating").value)||null,quality:$("movieQuality").value.trim(),file_size:$("movieSize").value.trim(),poster_url:pub.publicUrl,is_premium:$("moviePremium").checked,is_featured:$("movieFeatured").checked,is_visible:$("movieVisible").checked};
    const {data:movie,error}=await client.from("movies").insert(payload).select("id").single();
    if(error){toast("Movie save fail: "+error.message);return}
    const {error:linkError}=await client.from("velora_movie_links").insert({movie_id:movie.id,download_url:$("movieDownload").value.trim()});
    if(linkError){toast("Movie save ho gayi, lekin link save nahi hua: "+linkError.message);return}
    $("movieForm").reset();toast("Movie successfully add ho gayi.");loadMovies();loadAdmin();
  }
  function selectPlan(days){
    const amount=cfg.planPrices?.[days];if(!amount){toast("config.js mein is plan ki price set karein.");return}
    $("selectedPlan").value=days;$("paymentAmount").value=amount;$("paymentTitle").textContent=`${days}-day membership · ${money(amount)}`;$("paymentForm").classList.remove("hidden");
    if(!currentUser){toast("Request submit karne ke liye login zaroori hai.")}
    $("paymentForm").scrollIntoView({behavior:"smooth",block:"center"});
  }
  function init(){
    $("upiId").textContent=cfg.upiId||"Set in config.js";
    [7,30,90].forEach(d=>$("price"+d).textContent=money(cfg.planPrices?.[d]||0));
    document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
    document.querySelectorAll("[data-jump]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.jump)));
    document.querySelectorAll("[data-plan]").forEach(b=>b.addEventListener("click",()=>selectPlan(Number(b.dataset.plan))));
    $("searchInput").addEventListener("input",filterMovies);$("genreFilter").addEventListener("change",filterMovies);
    function setAuthTab(channel){otpChannel=channel;$("emailTab").classList.toggle("active",channel==="email");$("phoneTab").classList.toggle("active",channel==="phone");$("adminTab").classList.toggle("active",channel==="admin");$("otpSendForm").classList.toggle("hidden",channel==="admin");$("otpVerifyForm").classList.add("hidden");$("adminAuthForm").classList.toggle("hidden",channel!=="admin");$("authHelp").textContent=channel==="phone"?"Mobile OTP ke liye SMS provider Supabase mein configure hona zaroori hai.":channel==="email"?"New users OTP verify karte hi account bana sakte hain.":"Admin ka existing email/password login yahin se hoga.";if(channel!=="admin"){$("otpContactLabel").innerHTML=channel==="email"?'Email address<input id="otpContact" type="email" required autocomplete="email" placeholder="name@example.com">':'Mobile number<input id="otpContact" type="tel" required autocomplete="tel" placeholder="+919876543210">';$("sendOtpBtn").textContent=channel==="email"?"Send Email OTP":"Send SMS OTP"}}
    $("emailTab").onclick=()=>setAuthTab("email");$("phoneTab").onclick=()=>setAuthTab("phone");$("adminTab").onclick=()=>setAuthTab("admin");
    $("otpSendForm").addEventListener("submit",async e=>{e.preventDefault();if(!requireClient())return;otpDestination=$("otpContact").value.trim();const payload=otpChannel==="email"?{email:otpDestination,options:{shouldCreateUser:true}}:{phone:otpDestination,options:{shouldCreateUser:true}};const {error}=await client.auth.signInWithOtp(payload);if(error){toast("OTP send nahi hua: "+error.message);return}$("otpSendForm").classList.add("hidden");$("otpVerifyForm").classList.remove("hidden");toast(otpChannel==="email"?"Email OTP bhej diya gaya.":"SMS OTP bhej diya gaya.")});
    $("otpVerifyForm").addEventListener("submit",async e=>{e.preventDefault();if(!requireClient())return;const token=$("otpCode").value.trim();if(!token){toast("OTP enter karein.");return}const payload=otpChannel==="email"?{email:otpDestination,token,type:"email"}:{phone:otpDestination,token,type:"sms"};const {error}=await client.auth.verifyOtp(payload);if(error){toast("OTP verify nahi hua: "+error.message);return}toast("Login successful");$("authDialog").close();$("otpVerifyForm").reset();await sessionRefresh()});
    $("resendOtp").onclick=async()=>{if(!requireClient()||!otpDestination)return;const payload=otpChannel==="email"?{email:otpDestination,options:{shouldCreateUser:true}}:{phone:otpDestination,options:{shouldCreateUser:true}};const {error}=await client.auth.signInWithOtp(payload);toast(error?error.message:"Naya OTP bhej diya gaya.")};
    $("adminAuthForm").addEventListener("submit",async e=>{e.preventDefault();const {error}=await client.auth.signInWithPassword({email:$("adminEmail").value.trim(),password:$("adminPassword").value});if(error){toast(error.message);return}$("authDialog").close();toast("Admin login successful");await sessionRefresh()});
    setAuthTab("email");
    $("paymentForm").addEventListener("submit",submitPayment);$("movieForm").addEventListener("submit",addMovie);
    $("copyUpi").onclick=()=>navigator.clipboard?.writeText(cfg.upiId||"").then(()=>toast("UPI ID copied"));
    sessionRefresh();client?.auth.onAuthStateChange(()=>setTimeout(sessionRefresh,0));
  }
  function filterMovies(){const q=$("searchInput").value.toLowerCase(),g=$("genreFilter").value;renderMovieGrid($("movieGrid"),movies.filter(m=>(m.title||"").toLowerCase().includes(q)&&( !g||m.genre===g)))}
  document.addEventListener("DOMContentLoaded",()=>{
    try { init(); }
    catch(error) { console.error("Velora initialization failed:",error); const t=$("toast"); if(t){t.textContent="Page setup mein error hai. index.html aur app.js versions check karein.";t.style.display="block";} }
  });
})();
