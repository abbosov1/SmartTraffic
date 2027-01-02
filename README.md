# Smart Traffic

[Intervyu sahifasi](https://abbosov-ml-portfolio.static.hf.space/lab.html#traffic) · [Web ilova](https://abbosov-smart-traffic.static.hf.space/) · [Kod](traffic.py)

YOLOv10n, kadrlararo siljish, IoU va Hungarian algoritmi orqali harakat yo‘li kuzatiladi. Bir obyekt tanlangan chiziqdan o‘tganda bir marta hisoblanadi. Namuna Roboflow videosining dastlabki qismi. Model og‘irliklari AGPL-3.0. Kamera silkinishi, to‘silish, qayta topilgan obyektlar va tun sharoiti xato keltirib chiqarishi mumkin.

## 2026-yil 22-dekabr

| Ko‘rsatkich | Qiymat |
|---|---:|
| frames | 210 |
| seconds | 16.76 |
| peak | 5 |
| crossings | 7 |
| up | 2 |

## Ishga tushirish

[Web demo](https://abbosov-smart-traffic.static.hf.space/) · [Terminal qo‘llanmasi](WEB.md) · [Model va datasetlar](sources.json)

Upload a road video, set the counting line, track vehicles in both directions and export crossing events.

```bash
./start-web.sh
```

## Python tajribasi

Linux va Python 3.12. Katta fayllar birinchi ishga tushishda yuklanadi. Natija `runs/report.json` ichiga yoziladi.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python experiment.py
```

## Manbalar

- [data/vehicles.mp4](https://media.roboflow.com/supervision/video-examples/vehicles.mp4)
- [data/yolo.onnx](https://huggingface.co/onnx-community/yolov10n/resolve/main/onnx/model.onnx)

## Chiziqdan o‘tishni tasdiqlash

Transport yangi tomonda ketma-ket ikki kuzatuv davomida qolsa va kamida uchta kuzatuv mavjud bo‘lsa, bir marta sanaladi. Orada neytral zonaga yoki boshlang‘ich tomonga qaytish tasdiqni bekor qiladi. Chiziqning har ikki tomonidagi 3 pikselgacha bo‘lgan masofa neytral zona hisoblanadi (brauzerdagi ichki koordinata birliklarida; quyidagi taqqoslashga qarang). Masalan, −6, +6, +8 siljishlari bitta o‘tish beradi. 56% chiziqda saqlangan 210 kadrdan yana 7 ta o‘tish chiqdi, 2 tasi yuqoriga.

Jadvalda tasdiqlangan kadr ko‘rsatiladi. Namuna qo‘lda belgilanmagan. Tur noto‘g‘ri aniqlansa yoki obyekt berkilsa, iz uzilishi mumkin.

```bash
node --test test_crossing.mjs && python -m unittest test_tracker
```

Bir martalik tebranish: −8, −9, +6, −8 ketma-ketligi oldin bitta noto‘g‘ri o‘tish, endi 0 beradi. Haqiqiy davom etgan −8, −9, +6, +9 ketma-ketligi 1 ta pastga o‘tish beradi; teskari yo‘nalish ham tekshiriladi. 210 ta saqlangan kadr, 56% chiziqda 7 ta hodisa (2 yuqoriga) o‘zgarmadi. Bu izlarni qayta hisoblash; mustaqil qo‘lda sanalgan video yoki detektor aniqligi emas. Ikki tasdiq tez yoki berkilgan transportni o‘tkazib yuborishi mumkin; yangi kun/tun namunalarida qo‘lda tekshirish kerak. Model og‘irliklari o‘zgarmadi.


## Kuzatuv uzilib qolsa (2026-12-27)

Ikkinchi tasdiq ketma-ket **tahlil qilingan** kadrda bo‘lishi kerak. Detektor bir kadrda obyektni topmasa, faqat kutilayotgan tasdiq bekor qilinadi; qisqa uzilishda saqlangan izning boshlang‘ich tomoni va avval sanalgan holati o‘chmaydi. Masalan, −8, −9, +6, [kadrda topilmadi], +9 ketma-ketligi eski kodda 1, yangi kodda 0 ta hodisa beradi; keyingi +12 kuzatuvida 1 marta sanaladi. Bu sintetik dasturiy sinov, qo‘lda belgilangan real transport aniqligi emas.

Saqlangan 210 kadrli izning 56% chizig‘ida 7 ta hodisa (2 yuqoriga, 5 pastga) va barcha tasdiq kadrlari o‘zgarmadi. Brauzer va Python uchun bir xil qoida; brauzerning greedy va lokal Hungarian iz bog‘lash algoritmlari farqli. Past tahlil chastotasi yoki uzoq berkilish haqiqiy o‘tishni o‘tkazib yuborishi mumkin. Model og‘irliklari va namuna o‘zgarmadi.

## Natija va tanlangan video mosligi (2026-12-28)

Yangi fayl tanlansa (hatto u ochilmasa), yuklashdan oldingi hisob va CSV eksportlari bekor qilinadi. Chiziq yoki tahlil tezligi o‘zgarsa, video qaytadan tahlil qilinishi kerak. Tahlil davomida taqqoslash va eksport tugmalari yopiq. Xatoda qisman yoki eski natija eksport qilinmaydi; foydalanuvchi ataylab to‘xtatsa, faqat amalda tahlil qilingan kadrlar saqlanadi va natija «To‘xtatildi» deb belgilanadi. Fayl tanlash oynasini bekor qilish natijani o‘zgartirmaydi.

`node --test test_crossing.mjs test_browser_state.mjs` — 8 ta yangi brauzer-handler sinovida eski kod 1/8, tuzatilgan kod 8/8 o‘tdi. Saqlangan 210 kadrli iz 56% chiziqda avvalgidek 7 hodisa (2 yuqoriga, 5 pastga) beradi. Media, DOM va model chaqiruvlari sinovda stub qilingan; real detektor aniqligi yoki yangi model og‘irliklari haqida xulosa qilinmaydi. CSV formatlari o‘zgarmadi.

## Brauzerda transport izlarini bog‘lash

Bir kadrdagi bir xil turdagi transport aniqlamalari tartibiga bog‘lanib qolmaslik uchun barcha mos harakat masofalari saralanadi va har bir iz hamda aniqlama ko‘pi bilan bir marta bog‘lanadi. Brauzerda greedy nearest-pair, lokal Python’da Hungarian algoritmi ishlatiladi. Masofa chegarasi, 3 kadrli uzilish va chiziqdan o‘tishni tasdiqlash qoidalari o‘zgarmadi.

Sintetik 6 kadrli, ikki transport qarama-qarshi yo‘nalishda o‘tadigan sinovda avval bir tartibda 2 ta, teskari tartibda 0 ta hodisa sanaldi; endi ikkala tartibda 2 ta (1 yuqoriga, 1 pastga). Har bir transport alohida ham tekshirilgan. Saqlangan 210 kadrli iz 56% chiziqda 7 ta hodisani saqlaydi. Bu dasturiy sinov; haqiqiy video yoki model aniqligining yangi bahosi emas. Model og‘irliklari o‘zgarmadi.


## Cheklangan izni qayta bog‘lash (2026-12-29)

Brauzerda avvalgi nearest-pair greedy saqlanadi. Kadrda bog‘lanmay qolgan aniqlama bo‘lsa, kichik moslik grafigida bitta mavjud juftni bo‘sh mos izga ko‘chirish orqali bitta yangi juft qo‘shishga urinadi. Mavjud juftlar soni kamaymaydi, tur va harakat bo‘yicha masofa filtri o‘zgarmaydi. Bu global optimal Hungarian emas: ikki yoki undan ko‘p ko‘chirish talab qilinadigan yo‘l tiklanmasligi mumkin.

Qo‘shimcha qidiruv 4 096 tagacha mos juftlik va 8 192 tagacha tekshiruv bilan cheklangan. Juda zich grafikda aynan avvalgi greedy natija qaytariladi; limitga yetilsa faqat shu paytgacha muvaffaqiyatli tuzatilgan juftlar saqlanadi. Katta grafikda boshlang‘ich greedy hisobining o‘zi sekinlashishi mumkin, real vaqt kafolati yo‘q.

To‘rt sintetik kadrdagi yaqin ikki iz avval ikkala tartibda 0 ta pastga o‘tish, endi ikkala tartibda 2 ta beradi. 1 000 deterministik sintetik grafikda 150 holatda jami 168 ta qo‘shimcha moslik, 850 holatda aynan avvalgi mosliklar saqlandi; hech birida moslik soni kamaymadi. Ikki ko‘chirishli misol, katta zich grafik, teng masofalar, tur va uzilish nazorati regressiya sinovlarida bor. 210 kadrli saqlangan izning 7 hodisasi o‘zgarmadi; bu namuna oldindan iz IDlarini saqlagan va yangi bog‘lash algoritmini tekshirmaydi. 300×900 va 900×300 sintetik zich stresslarda yangi qidiruv chetlab o‘tiladi va eski mosliklar aynan saqlanadi. Bu sintetik dasturiy sinovlar, haqiqiy transport izlash/aniqlash aniqligining yangi bahosi emas. Model og‘irliklari, video va hisob chizig‘i qoidalari o‘zgarmadi.

`node --test test_crossing.mjs` orqali sinovlar va eski/yangi stress vaqtlari chiqariladi. Vaqt qurilma va yuklamaga bog‘liq.


## Tahlil oralig‘i (2026-12-29)

Video tahlilida 240 ta kadr chegarasi o‘zgarmaydi. Yuklangan videoning davomiyligi D va tanlangan chastota fps bo‘lsa, dastur ko‘pi bilan min(240, ceil(D × fps)) kadrni 0 dan boshlab f / fps vaqtlarida tanlaydi. N ta muvaffaqiyatli kadr uchun tanlash oralig‘i [0, min(D, N/fps)), oxirgi tanlangan kadr (N−1)/fps; bu uzluksiz video kuzatuvi yoki har bir hodisani topish kafolati emas. Natija to‘liq, 240 kadr limitida qisman yoki foydalanuvchi to‘xtatgan deb ko‘rsatiladi. 0 kadrda oxirgi vaqt yo‘q. Xatoda natija va eksport bekor qilinadi. Qo‘lda taqqoslashda faqat ko‘rsatilgan oralig‘ini hisoblang; turli fps rejimlari uchun bir xil qisqa video oralig‘ini oldindan tanlang. Namuna uchun video davomiyligi yoki fps o‘ylab topilmaydi. Mavjud hodisa va taqqoslash CSV ustunlari o‘zgarmadi; vaqt oralig‘ini UI'dan yozib oling.

60 soniyali sintetik fixture, 30-soniyadagi bitta o‘tish: 2 fps 120 kadr (0–60 s, oxirgi 59.5), 5 fps 240 (0–48 s, oxirgi 47.8), 10 fps 240 (0–24 s, oxirgi 23.9). Birinchi ikki rejim o‘tishni ko‘rishi mumkin, uchinchisida hodisa namuna oralig‘idan tashqarida. Bu DOM/media/model stub bilan amaldagi handler sinovi; real video, detektor aniqligi, model og‘irliklari yoki yangi tracker natijasi emas.


## CSV tahlil oralig‘i (2027-01-01)

`analysis-scope.csv` bitta amaldagi tahlil yozuvini saqlaydi: manba turi, yakunlanish holati, tekshirilgan kadrlar, chiziq, fps, video davomiyligi, tanlash oralig‘ining kirmaydigan oxiri, oxirgi tanlangan kadr va yo‘nalishlar bo‘yicha jami sanoqlar. Hodisa bo‘lmasa ham alohida yozuv mavjud; `traffic.csv` eski ustunlarini saqlaydi va u bilan birga scope faylini saqlash kerak. `counts.csv` avvalgi oltita ustunni saqlaydi va scope maydonlarini qo‘shadi. Namunaning fps va vaqtlari noma’lum, bo‘sh qoldiriladi. Tahlil qilinmagan yoki 0 kadrli natija, jarayon va xatoda eksport yopiq; chiziq yoki fps o‘zgarsa eski natija bekor qilinadi. Bu hisobning qamrovi, model aniqligi emas.

## Detektor sifatining tarixiy tashqi auditi (2027-01-01 tahlili)

[2026-12-28 bir martalik audit](https://github.com/abbosov1/SmartTraffic/actions/runs/52183115433) avvaldan tanlangan, maxfiylik uchun xiralashtirilgan 24 ta kadrni 24 ta alohida harakatlanuvchi kamera videosidan baholagan. [Audit kodi](https://github.com/abbosov1/SmartTraffic/blob/dab70ffc08bba261d708453667d991fea02143a6/audit_external_detection.py) 94 ta inson belgilagan motorli transport qutisini `confidence >= 0.35` va bir-biriga moslangan `IoU >= 0.5` qoidasi bilan taqqoslagan. Bu yangi test emas; quyidagi xulosalar saqlangan haqiqiy CI logidan olingan. Auditdagi va [2027-01-01 manba versiyasidagi](https://github.com/abbosov1/SmartTraffic/blob/b8031e59d3874c3934db1095711d56ee0a13c9c0/webapp/app.js) detektor funksiyasi va sinflar xaritasi bir xil; [model SHA-256](https://github.com/abbosov1/SmartTraffic/blob/b8031e59d3874c3934db1095711d56ee0a13c9c0/web-assets.json) o‘sha auditdagidek.

Sinfdan qat’i nazar (neutral), 31 TP, 3 FP, 63 FN: precision 91.18%, recall 32.98%, F1 48.44%. Transport turi ham mos bo‘lishi talab qilinganda (typed):

| Tur | To‘g‘ri (TP) | Noto‘g‘ri (FP) | O‘tkazib yuborilgan (FN) | Haqiqiy belgi soni | Recall |
|---|---:|---:|---:|---:|---:|
| Car/SUV | 29 | 3 | 56 | 85 | 34.12% |
| Truck | 0 | 2 | 6 | 6 | 0% |
| Bus | 0 | 0 | 1 | 1 | 0% |
| Motorcycle | 0 | 0 | 0 | 0 | Baholanmagan |

Qolgan 2 ta noaniq Van/Other LV belgisi faqat sinfsiz taqqoslashda hisoblangan (typed auditda ularga ajratilgan bashoratlar: 0). Typed micro jami 29 TP/5 FP/63 FN, precision 85.29%, recall 31.52%, F1 46.03%. Yuk mashinasi/avtobus uchun namuna juda kichik, mototsikl belgisi esa mavjud emas. Shuning uchun bu turdagi aniqlikning umumiy bahosi emas.

Kadr bo‘yicha jami aniqlamalar 31+3=34, haqiqiy belgilar 31+63=94. 24 kadrdagi mutlaq sanoq xatosi o‘rtachasi (MAE) 2.5: mutlaq farqlar yig‘indisi 60, jami yetishmayotgan sanoq ham 60. Demak bu namunadagi hech bir alohida kadrda bashorat qilingan **transport soni** inson belgilagan sanoqdan oshmagan; ayrim kadrlarda noto‘g‘ri deteksiya bo‘lishi mumkin. Bu chiziqdan o‘tish sanoqlari emas. Kadrlar taqsimoti: 21 kunduz, 1 tong/shom, 2 tun. Tunda ishlash aniqligi yoki kun-tun farqi bo‘yicha xulosa uchun yetarli alohida o‘lchov yo‘q. Auditning saqlangan logida har bir kadrning bashorat qutilari, ishonch ballari va berkilish bo‘yicha alohida natijalar yo‘q; yangi per-class yoki per-night test sifatida ko‘rsatilmaydi.

**Keyingi baholash sharti:** boshqa qonuniy, avvaldan muzlatilgan, kamera/video guruhlari ajratilgan statsionar kamera videolarida barcha turlar, berkilish, kunduz/tun, iz IDlari va chiziqdan o‘tish yo‘nalishi/vaqti mustaqil belgilanishi kerak. Detektor va tracker alohida, bir xil tahlil oralig‘ida tekshiriladi; model tanlashda ishlatilgan namunalardan mustaqil bo‘lgan holda, alohida test to‘plamida threshold va tur kesimidagi natijalar baholanadi. [Brauzer iz bog‘lash](https://github.com/abbosov1/SmartTraffic/blob/b8031e59d3874c3934db1095711d56ee0a13c9c0/webapp/crossing.mjs) tur mosligini talab qiladi: tur o‘zgarishi iz uzilishiga olib kelishi mumkin, lekin bu 24 ta alohida kadr bunday vaqtli xatoni isbotlamaydi. Model og‘irliklari, tracker, CSV va demo o‘zgarmadi; yangi dataset yuklanmadi va inferensiya bajarilmadi.

## Brauzer hisob koordinatalari bo‘yicha diagnostika (2027-01-02)

Saqlangan izlarni qayta hisoblashda neytral zonaning yarim kengligi 3 / 2160 = 0.139% (asl 3840 × 2160 iz koordinatalari); 16:9 yuklangan videoda 3 / 486 = 0.617% (864 × 486 tahlil kanvasi), ya’ni balandlikka nisbatan taxminan 4.44 marta kengroq. Boshqa tomonlar nisbatida kanvas balandligi o‘zgaradi. Bu CSS o‘lchami emas. Hozirgi brauzer qoidasi har ikkala rejimda ham ichki koordinatadagi 3 piksel chegarasini ishlatadi; namuna yuklangan video uchun aynan bir xil neytral zonani tekshirmaydi.

`node --test test_crossing.mjs` sinovida ayni 210 kadr, iz IDlari, turlari, kadrlar tartibi va nisbiy quti koordinatalari ikki o‘lchamdagi ifodada taqqoslandi. 15–85% oralig‘idagi 71 chiziqdan 10 tasida jami yoki yo‘nalish sanoqlari, 49 tasida hodisalar ketma-ketligi (jumladan tasdiqlash kadrlari) farq qildi. Masalan:

| Chiziq | Asl 2160 balandlik (jami / ↑ / ↓) | 486 balandlik (jami / ↑ / ↓) |
|---|---:|---:|
| 42% | 5 / 2 / 3 | 3 / 2 / 1 |
| 54% | 7 / 3 / 4 | 7 / 2 / 5 |
| 56% | 7 / 2 / 5 | 7 / 2 / 5 |

56% da ham tasdiq kadrlari aynan bir xil emas. Kichik ifodani asl balandlik birliklariga qaytargan sinovda 71 holatning barchasidagi hodisalar va kadr sanoqlari asl natijaga aynan mos keldi. Sintetik nisbiy masofalar −0.010, −0.007, +0.004, +0.005 uchun asl ifodada bitta pastga o‘tish, 486 balandlikda esa 0; asl birliklarga qaytarishda bitta o‘tish chiqdi. Bu faqat diagnostika: umumiy koordinata konvensiyasi hali yangi sozlama sifatida qo‘shilmagan.

Qaysi chegara yaxshiroq ekanini mazkur izlar isbotlamaydi. Iz bog‘lashdagi masofa filtri, haqiqiy videoda YOLO inferensiyasi va detektor natijalari bu sinovga kirmagan. Mustaqil belgilangan o‘tishlar bilan yolg‘on va o‘tkazib yuborilgan hodisalarni alohida tekshirmasdan chegarani o‘zgartirmaymiz. Brauzer xatti-harakati, standart qiymatlar, CSV, namuna, model va demo o‘zgarmadi; yangi video yuklanmadi.
