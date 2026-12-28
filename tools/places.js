/* Makes app/assets/places.js from OpenStreetMap.
 * 1. Send tools/places-query.txt to an Overpass server and save the answer as osm.tsv.
 * 2. node tools/places.js osm.tsv app/assets app/assets/places.js
 * 3. Raise VERSION in vendors.js and run the tests. */
const fs=require('fs'),path=require('path');const [,,tsv,A,out]=process.argv;
require(path.resolve(A,'places.js')).find=()=>null;      // judge every name as if the old list did not exist
const V=require(path.resolve(A,'vendors.js')),H=require(path.resolve(A,'habits.js')),E=require(path.resolve(A,'engine.js'));
const lines=fs.readFileSync(tsv,'utf8').split('\n').filter(Boolean).slice(1);
const unq=s=>/^".*"$/.test(s=(s||'').trim())?s.slice(1,-1).replace(/""/g,'"'):s;
const SHOP={};const put=(c,h,l)=>l.split(' ').forEach(k=>SHOP[k]=[c,h]);
put('food','junk','bakery pastry confectionery ice_cream coffee tea chocolate');put('food','','supermarket convenience general dairy butcher greengrocer beverages deli frozen_food seafood spices health_food grocery nuts cheese department_store wholesale_food');
put('shop','shop','clothes shoes jewelry electronics mobile_phone computer cosmetics perfumery gift toys bag watches fashion fashion_accessories boutique fabric tailor sports video baby_goods houseware variety_store appliance leather hifi music musical_instrument second_hand outdoor florist art antiques');
put('travel','','car_repair car_parts motorcycle_repair motorcycle car tyres travel_agency fuel bicycle');put('health','','medical_supply optician chemist hearing_aids herbalist nutrition_supplements');put('school','','books stationery copyshop');
put('home','','furniture hardware paint interior_decoration tiles bed electrical bathroom_furnishing carpet curtain doityourself trade kitchen lighting glaziery flooring sanitary');put('smoke','smoke','tobacco e-cigarette');put('other','','hairdresser beauty dry_cleaning laundry massage tattoo pet');put('fun','fun','video_games games');
const AM={restaurant:['food','junk'],fast_food:['food','junk'],cafe:['food','junk'],ice_cream:['food','junk'],food_court:['food','junk'],juice_bar:['food','junk'],fuel:['travel',''],bus_station:['travel',''],car_wash:['travel',''],car_rental:['travel',''],pharmacy:['health',''],hospital:['health',''],clinic:['health',''],dentist:['health',''],school:['school',''],college:['school',''],university:['school',''],kindergarten:['school',''],language_school:['school',''],training:['school',''],driving_school:['school',''],library:['school',''],cinema:['fun','fun'],theatre:['fun','fun'],internet_cafe:['fun','fun'],swimming_pool:['fun','fun']};
const FUN=['fun','fun'];
function kind(r){ if(AM[r.am])return AM[r.am]; if(r.am)return null; if(r.shop)return SHOP[r.shop]||null;
 if(/^(theme_park|zoo|aquarium|museum|gallery|attraction|resort|camp_site)$/.test(r.tour))return FUN; if(r.tour==='hostel')return ['home','']; if(/^(hotel|motel|guest_house|chalet|apartment)$/.test(r.tour))return ['travel',''];
 if(r.lei==='park')return /fun|amuse|safari|adventure|water|theme|joy|play ?land|wonder|kids|family/i.test(r.n)?FUN:null; if(r.lei)return FUN; if(r.hc)return /laborator|hospital|clinic|pharmacy/.test(r.hc)?['health','']:null; return null; }
// Names people have. A shop called only by these can't be told from a person.
const NAMES=new Set((`muhammad mohammad mohammed muhammed md ahmed ahmad ali hassan hasan hussain husain hussein khan malik butt bhatti chaudhry chaudhary choudhry chaudhri ch raja rana sheikh shaikh shah syed sayed sayyed mirza mughal qureshi qureshy ansari siddiqui siddique hashmi rizvi naqvi zaidi kazmi bukhari gillani gilani jilani abbasi awan satti janjua gondal cheema chattha warraich waraich virk sandhu gill dogar jutt jatt arain rajput kamboh kakar achakzai khattak afridi yousafzai yusufzai orakzai bangash marwat wazir mehsud durrani popal shinwari mohmand baloch bugti marri mengal leghari khosa mazari lashari chandio soomro memon bhutto junejo jatoi abro shar brohi rind talpur mahar channa palijo
abdul abdur abdullah rehman rahman raheem rahim karim kareem aziz ghaffar jabbar sattar wahab wahid majeed majid hameed hamid hakeem hakim qadir qadeer latif razzaq razaq khaliq malik salam samad rauf rasheed rashid shakoor ghani haq basit hafeez hafiz nasir nasser naseer nazir nazeer bashir basheer munir muneer tahir zahid shahid khalid waleed walid tariq arif asif atif kashif yasir amir aamir umar umer omar usman uthman osman bilal hamza haider haidar abbas akbar asghar anwar akhtar aslam akram afzal ashraf arshad amjad azam azhar aziz babar badar danish daud dawood ejaz ijaz imran irfan iqbal ishaq ismail jamal jamil javed jawad junaid kamal kamran liaqat luqman mahmood mehmood mansoor maqsood masood mubarak mudassar mujahid mukhtar mumtaz murtaza musa mustafa muzammil nadeem naeem naveed noman nauman noor nawaz niaz qasim rafiq rafique rameez rehan riaz rizwan saad sabir sadiq saeed safdar sagheer sajid sajjad saleem salim salman sami sarfraz shabbir shafiq shafi shahbaz shahzad shakeel shams shaukat sher shoaib sohail suleman sulaiman sultan taimoor talha tanveer tanvir tauseef touqeer ubaid usama wajid waqar waqas waseem wasim yaqoob yaqub yousaf yousuf yusuf younas younis zafar zain zaman zeeshan zia zubair zulfiqar faisal fahad farhan farooq farrukh fayyaz fazal ghulam gul haji hammad haris haroon ibrahim idrees ikram ilyas inam isa jan jahangir junaid khurram khawar lal mian moin mohsin mubashir mushtaq nabeel nasim naseem owais parvez pervez pervaiz qaiser qamar raza rasool sardar shan shehzad sikandar tayyab umair wali yahya zakir zaheer zahoor iftikhar imtiaz intizar israr adnan adeel adil aftab ahsan ajmal akmal aqeel aqib asad asim ata awais ayaz ayub azeem bakhsh baksh bux buksh dilawar dost ehsan ehtisham fakhar faraz fareed farid fida ghazanfar gohar habib hadi hanif haseeb hashim ihsan ilahi illahi inayat irshad jafar jaffar jalal kaleem karam khadim khuda khurshid kifayat manzoor mazhar mehboob mehdi meer mir mirza moeen mohib momin mueen munawar murad nabi naveed nisar obaid qayyum rab raheel rashad rauf rustam sabri saif saifullah saqib shaban shafqat shahab shahid sharif shareef sheraz shiraz siraj subhan tabassum tufail wahab waris yar yaseen yasin zahir zaid zameer zareen
fatima ayesha aisha khadija zainab zeenat maryam mariam amna aamna asma asiya bushra farah farzana fauzia ghazala hina huma iqra irum javeria kausar kiran kulsoom laiba lubna madiha maha mahnoor mehwish misbah nadia naila najma nargis nasreen nazia nida nighat noreen parveen rabia rafia rahila rida riffat robina rubina rukhsana saba sadaf sadia saima saira salma samina samreen sana sania shabana shabnam shagufta shaheen shahida shamim shazia sidra sobia sumaira sundas tahira tasneem tehmina uzma yasmeen yasmin zahra zara zoya zubaida anum aqsa areeba alina hira mehak mina nimra noor sehrish warda naheed nishat bibi begum bano khatoon jan
allah dr doctor prof engr mr mrs miss sir baba bhai sahib saab sab chacha mama ustad pir hazrat maulana mufti qari and sons son brothers brother bros co the al el ul ur us e & n family group new shop center centre point house`).split(/\s+/));
// Places inside a payee that say where, not who.
const CITY=new Set('karachi lahore islamabad rawalpindi faisalabad multan peshawar quetta hyderabad sialkot gujranwala gujrat sargodha bahawalpur sukkur larkana abbottabad mardan swat murree gilgit skardu hunza jhelum sahiwal okara kasur sheikhupura chakwal attock mirpur muzaffarabad mansehra kohat bannu dera ghazi ismail nawabshah punjab sindh kpk balochistan pakistan pk clifton gulshan gulberg dha defence johar saddar model town phase block sector road rd street st market bazar bazaar chowk plaza mall tower branch no main near opposite opp north south east west old new city f g h i e'.split(' '));
const GENERIC=/^(?:(?:the|new|al|govt|government|public|private|local|general|main|old|city|pakistan|islamia|madina|madni|makkah|bismillah|small|big|mini|closed|empty|shop|shops|store|stores|market|home|office|building|room|house|centre|center|point|corner|place|food|foods|fast|cafe|hotel|restaurant|tea|chai|stall|tuck|pan|canteen|mess|kitchen|bakery|clinic|hospital|medical|school|college|university|academy|library|park|garden|gym|mobile|mobiles|auto|autos|car|motors|motor|bike|wash|service|services|station|pump|petrol|cng|gas|fuel|guest|rest|hostel|boys|girls|hair|beauty|salon|parlour|parlor|saloon|barber|men|women|kids|children|family|ladies|gents|and|of|for|in|at|dispensary|lab|laboratory|computer|computers|center|electric|electronics|furniture|hardware|book|books|stationary|stationery|mosque|masjid|bank|atm|parking|toilet|police|post|bus|stop|stand|adda|terminal|cinema|club|sports|ground|stadium|museum|fort|tomb|mandi|sabzi|fruit|vegetable|milk|dairy|meat|chicken|beef|fish|juice|ice|cream|sweets|sweet|pizza|burger|bbq|biryani|naan|nan|tandoor|karyana|kiryana|grocery|super|mart|cash|carry|plaza|mall|tower|traders|trading|enterprises|company|industries|agency|corporation|associates|international|national|royal|star|united|modern|best|good|quality|fresh|pure|one|two|three|first|second|1|2|3|4|5|\d+|a|b|c|d|e|f|g|h|i|j|k)(?: |$))+$/;
// Business words: a phrase with one of these can't be a person.
const BIZ=/restaurant|cafe|caf|coffee|tea|chai|hotel|pizza|burger|grill|kitchen|foods?\b|bakers|bakery|sweets|bbq|karahi|tikka|biryani|pulao|nihari|broast|shawarma|juice|ice cream|dhaba|inn\b|lounge|dine|dining|bistro|kabab|kebab|sajji|fish|chicken|store|mart|shop|traders|cloth|fabric|collection|boutique|garments|shoes|jewel|mobile|electronic|computer|tech|auto|motors|tyre|travels?|tours?|filling|petrol|cng|station|service|medical|medicos|pharma|chemist|hospital|clinic|lab|dental|optic|school|college|university|academy|institute|system|books|furniture|sanitary|hardware|paint|tiles|interior|electric|gym|fitness|club|park|resort|guest|hostel|motel|lodge|cinema|cineplex|museum|zoo|water|land\b|world|arena|gaming|games|sports|salon|beauty|spa\b|studio|tobacco|vape|cosmetic|gift|toys|bags|watch|perfume|attar|house|palace|point|corner|center|centre|enterprise|industr|express|sons|brothers|bros/;
// "Choudary" and "Chaudhry" are one name: compare without vowels, h, y and doubled letters.
const skel=s=>s.replace(/ph/g,'f').replace(/q/g,'k').replace(/w/g,'v').replace(/[aeiouhy]/g,'').replace(/(.)\1+/g,'$1');const SK=new Set([...NAMES].map(skel).filter(s=>s.length>1));
const isName=w=>NAMES.has(w)||CITY.has(w)||w.length<2||SK.has(skel(w));
const WEAK=/^(?:stores?|hotels?|motel|mart|shops?|shopping|traders?|trading|trade|enterprises?|company|co|house|centre|center|cent[re]{2}s?|point|corner|place|collection|general|super|new|old|al|the|and|cantt|town|phase|brothers|bros|sons|agency|services?|works?|workshop|repair|branch|bazaar|market|markets|chowk|estate|international|\d+|electric|repairing|khi|lhr|isb|rwp|office|block|sector)$/;
let stat={};const say=k=>stat[k]=(stat[k]||0)+1;const by=new Map();
for(const l of lines){const c=l.split('\t').map(unq);const r={am:c[2],shop:c[3],tour:c[4],lei:c[5],hc:c[6]};const lat=s=>/[a-z]{2}/i.test(s||'');let n=lat(c[9])?c[9]:lat(c[10])?c[10]:'';if(!n){say('no latin name');continue;}
 n=n.replace(/[\u0600-\u06ff\ufb50-\ufefc]+/g,' ').replace(/\(.*?\)|\[.*?\]/g,' ').split(/\s[-–|/,]+\s|,|\||;| @ /)[0].replace(/\s+/g,' ').trim();r.n=n;const k=kind(r);if(!k){say('kind not used');continue;}
 let p=V.plain(n.normalize('NFD').replace(/[\u0300-\u036f]/g,''));let w=p.split(' ');while(w.length>1&&CITY.has(w[w.length-1]))w.pop();if(w[0]==='the'&&w.length>2)w.shift();p=w.join(' ');
 if(p.length<5||w.length>6){say('too short or long');continue;}
 if(/govt|government|gov\b|primary|masjid|mosque|closed|empty|abandon|under construct|demolish|vacant|unknown|toilet|police|army|cantt|residence|\bhome of\b|dispensary|\bbhu\b|\brhc\b|\bdhq\b|\bthq\b|graveyard|cemetery|shrine|mazar|darbar|dargah|bank|\batm\b/.test(p)){say('not a payee');continue;}
 let m=by.get(p);if(!m)by.set(p,m={n,c:{},t:0});m.t++;const key=k.join('/');m.c[key]=(m.c[key]||0)+1;}
const res={};let kept=0;const all=[];
for(const [p,m] of by){const e=Object.entries(m.c).sort((a,b)=>b[1]-a[1]);if(e[0][1]/m.t<0.75){say('two kinds');continue;}const [cat,habit]=e[0][0].split('/');const w=p.split(' ');
 if(V.find(p)){say('already listed');continue;}
 if(GENERIC.test(p)){say('generic');continue;}
 if(w.every(isName)){say('like a person');continue;}
 const biz=BIZ.test(p);
 if(w.filter(isName).length*2>=w.length&&!biz){say('like a person');continue;}
 if(w.every(x=>isName(x)||WEAK.test(x)||GENERIC.test(x))){say('only a person\'s name and a common word');continue;}
 if((cat==='other'||cat==='smoke')&&!(habit==='smoke'&&/vap|smok|\bpan\b|naswa|cig|tobac|puff|pod/.test(p))){say('no useful kind');continue;}
 if(cat==='fun'&&/lake|\bcave|haveli|tomb|peak|\bpass$|valley|glacier|\bgate$|monument|chowk|bridge|temple|gurdwara|gurudwara|church|mandir|harai|qulcha|ruins|stupa|jheel|spring|waterfall|view ?point|graves?|house$|baradari|minar|statue|roundabout|camp ?site|academy|ground$|stadium/.test(p)){say('nobody pays there');continue;}
 if(/department|\bunit\b|leprosy|burns? cent|emergency|consultant|chowrangi|\bstand\b|truck|public works|\bward\b|\bcampus\b|laboratary|photostat|judici|godown|factory|\bjamia\b|darul|madra|^rp \d|\d{6}|\bchak\b|\bdeh \d|\brescue\b|vimax|\d m$|^online |\bbrig\b|\bcol\b|\bmaj\b|\bgen\b|bungalow|khalas|easy ?paisa|jazz ?cash|\bstreet\b|\bg[gb]?h?p?ss?\b|\bgbss\b|\bcomplaint|brt station|\bcity$/.test(p)||(/\bhouse$/.test(p)&&/\b(khan|ali|shah|malik|mr|dr|haji|sahib)\b/.test(p)&&!/food|guest|cloth|book|sweet|tea|biryani|kabab|bbq/.test(p))){say('not a payee');continue;}
 const strong=w.filter(x=>!/^(stores?|hotels?|mart|mobiles?|autos?|electronics?|collection|company|parking)$/.test(x)).join(' '),hint=E.categorise({learned:{}},'out',strong,'');
 if(hint!=='other'&&hint!==cat){say('words say otherwise');continue;}
 if(w.length===1&&m.t<2&&!/^(food|fun|shop)$/.test(cat)){say('too short or long');continue;}
 if(w.length===1&&p.length<6){say('too short or long');continue;}
 const now=E.categorise({learned:{}},'out',p,''),tag=H.tag(p);
 if(now===cat&&(habit===tag||!habit||(cat==='shop'||cat==='fun'))){say('words already tell');continue;}
 const g=res[cat+'/'+habit]=res[cat+'/'+habit]||[];g.push([p,m.n,m.t]);kept++;}
console.log(stat,'kept',kept);for(const k in res)console.log(k,res[k].length);
// One string per first letter, so a search reads a few kilobytes and nothing has to be prepared when the app starts.
const CODE={'food/junk':'a','food/':'b','travel/':'c','school/':'d','fun/fun':'e','health/':'f','home/':'g','shop/shop':'h','smoke/smoke':'i'};const L={};let n=0;
for(const k in res)for(const [p] of res[k]){(L[p[0]]=L[p[0]]||[]).push(p+'='+CODE[k]);n++;}
fs.writeFileSync(out,`/* ${n} restaurants, shops and places in Pakistan, made from OpenStreetMap on 27 December 2026.
 * \u00a9 OpenStreetMap contributors. This list is available under the Open Database Licence: openstreetmap.org/copyright
 * Made by tools/places.js. Do not edit by hand: put corrections in vendors.js, which always comes first. */
(function (root) {
  'use strict';
  var KINDS = { ${Object.entries(CODE).map(([k,c])=>{const [a,b]=k.split('/');return `${c}: ['${a}', '${b}']`;}).join(', ')} };
  var NAMES = {
${Object.keys(L).sort().map(c=>`    '${c}': '|${L[c].sort().join('|')}|'`).join(',\n')}
  };
  // The place a payee's name starts with, longest first: "shahi kulfi gulberg". One word alone must be the whole name.
  function find(words) {
    for (var n = Math.min(words.length, 6); n > 0; n--) {
      if (n === 1 && words.length > 1) return null;
      var p = words.slice(0, n).join(' '), list = NAMES[p.charAt(0)], at = list ? list.indexOf('|' + p + '=') : -1;
      if (at >= 0) { var k = KINDS[list.charAt(at + p.length + 2)]; return { name: p.replace(/(^| )([a-z])/g, function (m, a, c) { return a + c.toUpperCase(); }), cat: k[0], habit: k[1] }; }
    }
    return null;
  }
  var api = { count: ${n}, NAMES: NAMES, find: find };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Places = api;
})(this);
`);
let s=5;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;for(const k in res)console.log('\n#',k,res[k].length,Array.from({length:40},()=>res[k][Math.floor(rnd()*res[k].length)][0]).join(' | '));
