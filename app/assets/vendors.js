/* Shops, services and billers in Pakistan, and what kind of spending each one is.
 * One line per kind: [category, habit, names]. Names are separated by |. After = come other ways banks write the same name.
 *   ~name   counts only when it is the whole name, because it is also an ordinary word.
 * Leave out names that people also have (Imtiaz, Naheed, Warda) unless a second word makes them a shop.
 * To add a shop: put its name on the right line, raise VERSION, and run the tests. */
(function (root) {
  'use strict';
  var VERSION = 4;          // a new number makes Hisaab sort older payments again
  var LIST = [
    // ---- food: eating out ----
    ['food', 'junk', "Foodpanda=food panda=فوڈ پانڈا|KFC=k f c=kentucky fried|McDonald's=mc donalds=mcdonald=mc donald=mcd|Pizza Hut|Domino's=domino pizza|Subway|Hardee's=hardee|Burger King|Burger Lab|OPTP=one potato two potato|Cheezious|Savour Foods=savor foods=savour food|Howdy|Ranchers|Johnny & Jugnu=johnny and jugnu=j j johnny jugnu|Broadway Pizza|14th Street Pizza=14th st pizza=fourteenth street pizza|Kababjees=kababjee|Hot N Spicy=hot and spicy=hotnspicy"],
    ['food', 'junk', "Papa John's|Johnny Rockets|Fatburger|Burger O'Clock|Burger Hub|Burger Factory|Daily Deli=daily deli co|Mandarin Kitchen|California Pizza|Pizza Max|Pizza Point|Pizza Next|Pizza One|New York Pizza|Caesar's Pizza|Sicilian Pizza|Tehzeeb Pizza|Jalapeno Pizza|Crust Bros|Wild Wings|Chicken Cottage|Fri Chiks=frichicks=fri chick|AFC Fried Chicken|Al Baik=albaik|Texas Chicken|Popeyes|Nando's|TGI Fridays=t g i fridays|Fuddruckers|Steak Escape|Tuscany Courtyard|Mad Burger|Big Thick Burgerz|Smash Burger|Rice Bowl|Wok Express|Asian Wok|Ginsoy|Ginyaki|Chop Chop Wok|Sushi Bar"],
    ['food', 'junk', "Bundu Khan|Student Biryani|Karachi Biryani|Javed Nihari|Zahid Nihari|Butt Karahi|Lal Qila|Kolachi Restaurant|Do Darya|BBQ Tonight|Bar B Q Tonight=bar bq tonight=barbq tonight|Ghaffar Kabab|Meerath Kabab|Khan Baba Restaurant|Salt n Pepper=salt and pepper=salt pepper restaurant|Haveli Restaurant|Cooco's Den=coocos|Monal=monal restaurant|Des Pardes|Kabul Restaurant|Usmania Restaurant|Afridi Inn|Charsi Tikka|Nisar Charsi|Habibi Restaurant|Shinwari Restaurant|Tandoori Restaurant|Dera Restaurant|Arcadian Cafe|Cosa Nostra|Cafe Aylanto=aylanto|Cafe Zouk|Cafe Flo|Okra Restaurant|Xander's|Loafology|Eggspectation|Chikachino|Street 1 Cafe|Mocca Coffee|Hotspot Cafe|Roasters Coffee|Jade Cafe|Test Kitchen|Rina's Kitchenette|Ziafat Dining|Mystique Dining|Chotu Chaiwala"],
    ['food', 'junk', "Gloria Jeans=gloria jean|Tim Hortons=tim horton|Second Cup|Chaaye Khana=chaye khana=chai khana|Espresso Lounge|Coffee Planet|Coffee Bean|Dunkin=dunkin donuts|Krispy Kreme|Cinnabon|Starbucks|Costa Coffee|Quetta Cafe|Chai Shai|Chai Wala|Baskin Robbins|Hot Fusion|Movenpick|Yummy Ice Cream|Peshawari Ice Cream|Cafe Praha|Burning Brownie|Layers Bakeshop=layers bake shop|Sweet Creme|Fluffy Pancakes|Cheetay"],
    ['food', 'junk', "Gourmet=gourmet foods=gourmet bakers=gourmet sweets|Cakes & Bakes=cakes and bakes|Bread & Beyond=bread and beyond|Rahat Bakers|Tehzeeb=tehzeeb bakers|Kitchen Cuisine|Shezan Bakers|United King|Hobnob=hob nob|Delizia|Sacha's Bakery|Masoom's=masooms bakers=masoom bakers|Pie in the Sky|Nirala Sweets=nirala|Rehmat e Shereen=rehmat e shirin|Fresco Sweets|Bombay Bakery|Doce=doce bakers|Malmo Bakery|Jamil Sweets|Ambala Bakery=ambala sweets|Khalifa Bakers=khalifa nankhatai|Rasheed Sweets|Fazal Sweets|Shireen Mahal|Data Bakers|Crumble Bakery"],
    // ---- food: groceries ----
    ['food', '', "Imtiaz=imtiaz super=imtiaz supermarket=imtiaz mega=imtiaz store=imtiaz mart=imtiaz market=imtiaz express=imtiaz departmental|Carrefour|Hyperstar=hyper star|Metro Cash & Carry=metro cash and carry=metro cash carry=metro pakistan=metro habib cash|Al-Fatah=alfatah|Naheed=naheed super=naheed supermarket=naheed store=naheed market=naheed pk|Chase Up|Chase Value=chase value centre=chase value center|Chase Superstore=chase super store=chase departmental|Bin Hashim=bin hashim supermarket|Diamond Super Market|SPAR|Utility Stores=utility store=utility stores corporation|CSD=csd shop=csd store=canteen stores|Jalal Sons|Euro Store|Green Valley=greenvalley|Punjab Cash & Carry=punjab cash carry=punjab cash and carry|Madina Cash & Carry=madina cash carry|Save Mart=savemart|Rahim Store=raheem store|HKB|Esajee=esajees=esajee s|Springs Store=springs stores|Agha Supermarket=agha super|Ebco|Shaheen Grocers=shaheen grocer|D Watson Grocery|Kausar Mart|Pandamart=panda mart|Krave Mart=kravemart|GrocerApp=grocer app|Airlift Express|Bazaar App|QnE=qne pk|Fresh Basket|Fresh Street|Meat One|Meat Expert|K&N's=k n s=kandns=kn chicken|Zenith Meat|Menu Foods|Nestle|Dayfresh|Prema Milk|Anhaar Milk|Al Rahim Dairy|Metro Online|Vegie Mart|Haji Karim Buksh=karim buksh|Ghani Supermarket|Sunday Bazaar|Itwar Bazaar|Sasta Bazaar|Model Bazaar"],
    // ---- bills ----
    ['bills', '', "K-Electric=kelectric=k electric ltd=karachi electric=kesc=کے الیکٹرک|LESCO=lahore electric|MEPCO=multan electric|FESCO=faisalabad electric|IESCO=islamabad electric|GEPCO=gujranwala electric|PESCO=peshawar electric|HESCO=hyderabad electric|QESCO=quetta electric|SEPCO=sukkur electric|TESCO Tribal Electric=tribal electric|SNGPL=sui northern=sui gas|SSGC=sui southern=ssgcl|WASA=lwasa=rwasa=fwasa=gwasa=hwasa=pwasa=qwasa=mwasa|Karachi Water Board=kwsb=kwsc=karachi water=karachi water sewerage|WSSP|WSSC|CDA=capital development authority|Bahria Town Bills=bahria town electricity=bahria khi electricity=bahria khi water"],
    ['bills', '', "PTCL=pakistan telecommunication=flash fiber|Nayatel|StormFiber=storm fiber=cybernet=cyber internet|Transworld=transworld home|Optix=optix pakistan|Fiberlink|Connect Communications|Multinet|WorldCall=world call|Witribe=wi tribe|Qubee|Wateen|Fiber Beam=fiberbeam|Xtream Fiber|SonicFiber=sonic fiber|Enigma Fiber|Frontier Broadband|Nation Internet|Star Net|Comsats Internet|NTC=national telecommunication|Webnet Pakistan|Redtone|KK Networks|Tes Media|Super Broadband|Charji|LPG Gas"],
    // ---- mobile ----
    ['load', '', "Jazz=mobilink=jazz load=jazz super card|Zong=zong 4g=cmpak|Telenor=djuice|Ufone=u fone=onic|SCOM|ROX"],
    // ---- travel ----
    ['travel', 'ride', "Careem|Uber|inDrive=in drive=indriver=in driver|Yango|Bykea=by kea|SWVL|Siayara|Taxi Service|Radio Cab"],
    ['travel', '', "PSO=pakistan state oil=pso petrol=pso pump|Shell=shell pakistan=shell petrol|Total Parco=~total=totalenergies=total energies=total petrol=total pump=parco=totalparco|Attock Petroleum=attock petrol=apl petrol=attock pump|Caltex|Hascol|GO Petroleum=gas and oil pakistan=gas oil pakistan=go petrol=go pump|Byco|Cnergyico|Be Energy|Euro Oil|Admore=admore gas|Zoom Petroleum|Flow Petroleum|Puma Energy|Quality 1 Petroleum|Exceed Petroleum|Askar Oil|OGDCL CNG"],
    ['travel', '', "Daewoo Express=daewoo=daewoo bus|Faisal Movers|Skyways=sky ways|Niazi Express|Road Master=roadmaster|Q Connect=qconnect|Bilal Travels|Sania Express|Waraich Express|Kohistan Express|Kainat Travels|Rajput Travels|Al Makkah Express|Silk Route|NATCO|Bookme=book me pk=bookme pk|Sastaticket=sasta ticket|Bookkaru|Pakistan Railways=pak railways=pakrail=railway|PIA=pakistan international airlines=piac|Airblue=air blue|AirSial=air sial|Serene Air|Fly Jinnah=flyjinnah|Emirates Airline=emirates airlines|Qatar Airways|Etihad Airways|Flydubai=fly dubai|Air Arabia|Saudia=saudi airlines|Booking.com=booking com|Agoda|Airbnb|Jovago"],
    ['travel', '', "M-Tag=mtag=m tag=one network=motorway toll=onelink m tag|NHA Toll=nha|FWO Toll=fwo|Metro Bus=metrobus=punjab masstransit=mass transit|Orange Line|Green Line BRT=green line|TransPeshawar=zu card=brt peshawar|Peoples Bus=peoples bus service|PakWheels=pak wheels|Honda Service|Toyota Service|Suzuki Service|Atlas Honda|Total Quartz|Yokohama Tyres|General Tyre|Panther Tyres"],
    // ---- shopping: clothes and shoes ----
    ['shop', 'shop', "Khaadi|Outfitters|Gul Ahmed=gulahmed=ideas by gul ahmed=gulahmed ideas|Sapphire=sapphire retail|Nishat Linen=nishat textile|Alkaram=alkaram studio=alkaram textile=al karam studio=al karam textile|J.=~j=junaid jamshed=j dot=jdot=j junaid jamshed|Bonanza Satrangi=bonanza garments=satrangi|LimeLight=lime light|Beechtree=beech tree|Zellbury|Edenrobe=eden robe|Bareeze|Kayseria|Sana Safinaz|Maria B=mariab|Asim Jofa|Cross Stitch|Generation=~generation=generation pk=generation clothing|Ego=~ego=wear ego|Ethnic by Outfitters=ethnic by=~ethnic|Breakout=~breakout|Saya=~saya=saya pk|So Kamal|Warda=warda designer=warda prints|Zeen=~zeen=zeen woman|Rang Ja|Chinyere|Motifz|Ideas=~ideas=ideas home=ideas store|Lawrencepur|ChenOne=chen one|Orient Textiles|Firdous Cloth=firdous fashion|Lala Textile|Salitex|LSM Fabrics|Mausummery|Image Fabrics|Agha Noor|Baroque=~baroque|Mushq|Ittehad Textiles|Tarzz|Threads & Motifs=threads and motifs|Hajra Textile|Rashid Textiles"],
    ['shop', 'shop', "Levi's|Diners=~diners=diners pk|Cougar=~cougar=cougar clothing|Cambridge Shop=the cambridge shop=cambridge garments|Royal Tag|Uniworth|Almirah|Charcoal Clothing=~charcoal|Monark|Brumano|Equator Stores|Furor|One Clothing|Mango=~mango=mango fashion|Leisure Club|Crossroads=~crossroads|Splash Fashion|Max Fashion|Stoneage=stone age|Forecast=~forecast|Engine Clothing=~engine|Hub Leather=~hub|Jafferjees|Hopscotch|Minnie Minors|Rollover Kids=~rollover|Bachaa Party=bacha party|Mothercare|Pepperland|Zubaida's|Amir Adnan|Deepak Perwani|HSY|Republic by Omar Farooq"],
    ['shop', 'shop', "Bata|Servis=service shoes=servis shoes|Stylo=stylo shoes|Ndure|Borjan|Hush Puppies|Metro Shoes|Unze London=unze|Insignia Shoes=~insignia|Clarks|Skechers|Nike|Adidas|Puma Store|Charles & Keith=charles keith=charles and keith|Aldo|Walkeaze|ECS Shoes=~ecs|Starlet Shoes|Logo Shoes|Shoe Planet|Calza|Urban Sole|Digitech Shoes|Epcot Shoes|1st Step=first step shoes|English Boot House|Heels Shoes"],
    // ---- shopping: beauty, home and general ----
    ['shop', 'shop', "Miniso|Saeed Ghani|WB by Hemani=hemani herbal=hemani store|Conatural|Golden Pearl|Medora|Scentsation|Bonanza Fragrance|Scents n Stories=scents and stories|The Body Shop=body shop|Luscious Cosmetics|Just B|Makeup City|Just4Girls=just 4 girls|Bagallery|Vegas Cosmetics=vegas pk|Highfy|Dollar Store=one dollar shop|Chase Home|Sana Sultan Jewels|ARY Jewellers|Damas Jewellery|Toys R Us|Bags & Bags|D Watson Cosmetics"],
    ['shop', 'shop', "Daraz=daraz pk=دراز|Temu|AliExpress=ali express|Alibaba|Amazon=amzn=amazon mktplace|eBay|Shein|OLX|PriceOye=price oye|Telemart=tele mart|Shophive=shop hive|iShopping|Homeshopping=home shopping|Mega.pk=mega pk|Goto.com.pk=goto com|Yayvo|Symbios|Buyon|Laam=~laam=laam pk|Clicky|Elo=~elo=export leftovers|Markaz App=markaz technologies|Savyour|Czone=c zone|Galaxy Computers|Junaid Tech|Paklap|ZahComputers=zah computers|Hafeez Centre=hafeez center|Techno City|Samsung|Xiaomi=mi store|Infinix|Tecno Mobile|Haier|Dawlance|Orient Electronics|Gree=~gree|PEL Appliances=~pel|Changhong Ruba|Singer Pakistan|Audionic|Ronin=~ronin=ronin official|Zero Lifestyle|Dany Technologies|Faster Accessories|Decathlon"],
    // ---- health ----
    ['health', '', "Dvago=d vago|Servaid=servaid pharmacy|Fazal Din's Pharma=fazal din pharma=fazal din pharmacy=fazal din sons=fazal din family|Clinix=clinix pharmacy|Shaheen Chemist|D Watson=d watson chemist=dwatson|Sehat.com.pk=sehat com pk|Time Medico|Kausar Medicos|Green Plus Pharmacy|Mahmood Pharmacy|Marham=marham pk|Oladoc|Healthwire|Dawaai=dawaai pk|Medicalstore.com.pk|Emeds=emeds pk|Tibbi Medical|Hamdard Dawakhana=hamdard laboratories|Qarshi Industries=qarshi dawakhana|Marhaba Laboratories"],
    ['health', '', "Chughtai Lab=chughtais lab=chughtai labs=chughtai healthcare=chughtai medical=chughtai pharmacy|Shaukat Khanum=skmch=shaukat khanam|Aga Khan Hospital=aga khan university hospital=akuh=aga khan lab|Islamabad Diagnostic Centre=idc lab=islamabad diagnostic|Essa Lab=essa labs=dr essa lab=dr essa laboratory=essa laboratory|Citi Lab|Excel Labs|Test Zone|Dow Lab|Sind Lab|Alnoor Diagnostic|Liaquat National=liaqat national|Ziauddin Hospital=dr zaiuddin hospital|South City Hospital|Patel Hospital|Indus Hospital|Tabba Heart|Hameed Latif|Doctors Hospital|National Hospital|Farooq Hospital|Shifa International=shifa hospital|Maroof Hospital|Kulsum International|Quaid e Azam International Hospital|Medicare Hospital|Saifee Hospital|Memon Medical|Ittefaq Hospital|Evercare|Max Health|Rehman Medical Institute|Northwest General|LRBT|Al Shifa Eye|SIUT=~siut=siut hospital|Lens Master|Vision Express Optics"],
    // ---- school ----
    ['school', '', "Beaconhouse|The City School=city school|Roots Millennium=roots school=roots international=roots ivy|Lahore Grammar=lgs|Educators School=the educators|Allied School=allied schools|Dar e Arqam|Smart School|KIPS=~kips=kips academy|Punjab College=punjab group of colleges|Superior College=superior university|Froebel's|Headstart School|Karachi Grammar|Aitchison|Bahria College|Army Public School=aps school|Fauji Foundation School|LUMS=~lums=lahore university of management|NUST=~nust=nust islamabad|FAST NUCES=nuces|IBA Karachi|COMSATS University=comsats|Virtual University|Allama Iqbal Open University=aiou|UET Lahore|University of the Punjab=punjab university|Iqra University|SZABIST|Riphah|UMT Lahore|UCP Lahore|Air University|HEC=higher education commission|Udemy|Coursera|British Council|Liberty Books|Readings Bookstore=~readings|Ferozsons|Paramount Books|Oxford University Press|Taleem Finance|TCS Schools"],
    // ---- home ----
    ['home', '', "Interwood|Habitt|Index Furniture|Master MoltyFoam=molty foam=moltyfoam|Diamond Supreme Foam|Berger Paints|Dulux|Nippon Paint|Master Tiles|Zameen.com=zameen com|Graana|Urban Galleria|United Foam|Dura Foam"],
    // ---- loans and instalments ----
    ['committee', '', "Kistpay=kist pay|QistBazaar=qist bazaar=qistbazar|Qist Market|KalPay=kal pay|Baadmay=baad may|Oraan|Akhuwat=akhuwat islamic microfinance|Kashf Foundation|HBFC=house building finance|Barwaqt|EasyLoan|Abhi Salary Advance"],
    // ---- games, films and subscriptions ----
    ['fun', 'subs', "Netflix|Spotify|YouTube=youtube premium|Google Play=google play apps=google one|PUBG=pubg mobile|Steam=~steam=steam games=steam purchase=steampowered|PlayStation=play station network=sony playstation|Xbox|Garena=free fire|Roblox|Epic Games|EA Sports|Apple Services=apple com=itunes|Amazon Prime=prime video|Disney Plus|Tapmad|Tamasha|Myco|ARY Zap|Starzplay|Canva|ChatGPT=openai=chatgpt subscr|Microsoft 365=microsoft office|Adobe|Zoom.us=zoom us|TikTok=tiktok coins|Snapchat|Tinder|LinkedIn"],
    ['fun', 'fun', "Cinepax|Cue Cinemas|Nueplex|Universal Cinemas|Arena Cinema|Atrium Cinemas|Joyland|Sindbad's|Fun City|Super Space|Lahore Zoo|Shapes Gym|Structure Gym|Super Cinema|Neuplex|Mega Multiplex|The Place Cinema|Dreamworld Resort=dream world resort|Cosy Water Park|Sozo Water Park|Fiesta Water Park|Sunway Lagoon|Wonderland Amusement|Chacha Jee Amusement|Rush Arena|Bounce Pakistan|Winterland=winter land|Lok Virsa|Mohatta Palace|Pakistan Monument Museum|Bookitnow=book it now|Ticketwala=ticket wala"],
    ['other', '', "Depilex|Nabila Salon|Toni & Guy=toni and guy"],
    ['smoke', 'smoke', "Pakistan Tobacco|Philip Morris|Vape Mall|Vape Station|Vapebazaar|Velo=~velo=velo pk"],
    // ---- charity, government, insurance and delivery ----
    ['sadaqah', '', "Edhi Foundation=edhi welfare=edhi trust|Saylani Welfare=saylani trust|Chhipa Welfare=chhipa foundation|Alkhidmat=al khidmat|JDC Foundation=jdc welfare|Baitussalam=bait us salam|The Citizens Foundation=citizens foundation=tcf|Al-Mustafa Welfare=al mustafa welfare|Fauji Foundation|Dawat-e-Islami=dawat e islami|Khubaib Foundation|Indus Health Network|Transparent Hands|Rizq=~rizq|SIUT Trust=siut trust=siut zakat|LRBT Trust|Kiran Foundation|Green Crescent Trust|Akhuwat Donations=akhuwat donation|Shaukat Khanum Donations=skmch donation=shaukat khanum zakat|Bait ul Maal=pakistan bait ul mal=bait ul mal|Panah Trust|Hunar Foundation|Minhaj Welfare|Al-Huda Welfare=al huda international welfare"],
    ['other', '', "FBR=federal board of revenue|NADRA|Passport Office=passport fee|Excise & Taxation=excise and taxation=excise taxation|ePay Punjab=epay punjab|ePay Sindh=epay sindh|PSID Challan=traffic challan=e challan|Dastak"],
    ['other', '', "State Life=state life insurance|EFU Life=efu|Jubilee Life=jubilee general=jubilee insurance|Adamjee Insurance=adamjee life|TPL Insurance|Pak Qatar Takaful=pak qatar|IGI Insurance|TCS Courier=~tcs=tcs express|Leopards Courier=leopard courier=leopards|M&P Courier=m p courier=muller phipps|Trax Logistics|PostEx|Call Courier|BlueEx=blue ex|Pakistan Post|DHL|FedEx"]
  ];
  // Banks and wallets whose names contain a shop's name. Money going to them is not shopping.
  var NOT = ['jazz cash', 'jazzcash', 'telenor microfinance', 'telenor bank', 'mobilink microfinance', 'mobilink bank', 'habib metro', 'habib metropolitan', 'easypaisa telenor', 'on google play', 'from google play', 'google play store', 'samsung pay', 'samsung wallet', 'apple pay'];

  // Small letters, one space between words: "FOODPANDA*ORDER", "Mc-Donald's".
  function plain(s) { return String(s || '').toLowerCase().replace(/['’`]/g, '').replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').replace(/^ | $/g, ''); }

  // Shown names that people also have. Only their longer forms are searched for.
  var SHY = { imtiaz: 1, naheed: 1, warda: 1, jalal: 1 };
  var first = Object.create(null), whole = Object.create(null), count = 0;
  function put(words, v) { var w = words.split(' '); (first[w[0]] = first[w[0]] || []).push({ w: w, v: v }); }
  LIST.forEach(function (row) {
    row[2].split('|').forEach(function (item) {
      var names = item.split('='), v = { name: names[0], cat: row[0], habit: row[1] }, exact = names.length > 1 && names.slice(1).some(function (n) { return n.charAt(0) === '~'; });
      count++;
      names.forEach(function (n, i) {
        if (n.charAt(0) === '~') { whole[plain(n)] = v; return; }
        var p = plain(n);
        if (!i && (exact || SHY[p]) && p.indexOf(' ') < 0) return;
        put(p, v);
        if (p.indexOf(' ') > 0 && p.replace(/ /g, '').length > 6) put(p.replace(/ /g, ''), v);      // "BURGERKING"
      });
    });
  });
  NOT = NOT.map(function (n) { return ' ' + n + ' '; });

  // The shop named in a text, or null. The longest name wins, so "Metro Shoes" is not "Metro".
  var known = Object.create(null), size = 0;
  function find(text) {
    var t = plain(text);
    if (!t) return null;
    if (known[t] !== undefined) return known[t];
    var rest = ' ' + t + ' ';
    NOT.forEach(function (n) { if (rest.indexOf(n) >= 0) rest = rest.split(n).join(' - '); });
    var words = rest.slice(1, -1).split(' '), best = whole[t] || null, long = best ? 99 : 0;
    for (var i = 0; i < words.length; i++) (first[words[i]] || []).forEach(function (o) {
      for (var k = 1; k < o.w.length; k++) if (words[i + k] !== o.w[k]) return;
      var n = o.w.join('').length;
      if (n > long) { long = n; best = o.v; }
    });
    if (++size > 3000) { known = Object.create(null); size = 0; }
    return (known[t] = best);
  }

  var api = { VERSION: VERSION, LIST: LIST, count: count, plain: plain, find: find };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Vendors = api;
})(this);
