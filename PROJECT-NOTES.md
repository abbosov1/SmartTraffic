# Loyiha yangiliklari

## 2027-01-01 · Detektor tur kesimida va sanoq xatosida

[Tarixiy tashqi audit CI logi](https://github.com/abbosov1/SmartTraffic/actions/runs/52183115433) va [audit kodi](https://github.com/abbosov1/SmartTraffic/blob/dab70ffc08bba261d708453667d991fea02143a6/audit_external_detection.py) qayta ko‘rib chiqildi: sinfsiz 31/94 to‘g‘ri aniqlama (recall 32.98%), turi ham mos bo‘lganida car/SUV 29/85, truck 0/6, bus 0/1, motorcycle uchun namuna yo‘q. 24 kadrda 34 bashorat, 94 belgi, sanoq MAE 2.5: 24 × 2.5 = 60 va 94 − 34 = 60, shuning uchun hech bir kadrda jami transport soni ortiqcha baholanmagan. Bular 24 alohida harakatlanuvchi kamera kadrining tarixiy deteksiya natijalari, chiziqdan o‘tish yoki tun aniqligi emas. [README](README.md#detektor-sifatining-tarixiy-tashqi-auditi-2027-01-01-tahlili) yangi, guruhlar bo‘yicha mustaqil belgilangan statsionar kamera videosi baholash shartini bayon qiladi. Detektor/iz bog‘lash kodi, model og‘irliklari, ma’lumot va demo o‘zgarmadi; yangi inferensiya yoki yuklash bajarilmadi.

## 2026-12-28 · Hisob natijasining izchilligi

Yangi fayl, chiziq yoki kadr chastotasi eski natijani bekor qiladi. Xato yoki davom etayotgan tahlil natijalari eksport qilinmaydi; ataylab to‘xtatilganda o‘lchangan qisman natija aniq belgilangan holda saqlanadi. Brauzer-handler sinovlari oldin 1/8, keyin 8/8; 210 kadrli izdan 7 ta hodisa o‘zgarmadi. Detektor qayta baholanmadi, og‘irliklar o‘zgarmadi.

## 2026-12-27 · Uzilgan tasdiqni qayta boshlash

Yo‘qolgan tahlil kadri kutilayotgan ikkinchi tasdiqni bekor qiladi, lekin qisqa uzilishda izning boshlang‘ich tomoni va sanalgan holati saqlanadi. Sintetik sinovda oldin 1 bo‘lgan uzilgan tasdiq endi 0; keyingi ketma-ket kuzatuvda 1. 210 kadrli saqlangan izdagi 7 hodisa (2 yuqoriga) va tasdiq kadrlarining barchasi o‘zgarmadi. Node 5 va Python 6 sinovlari o‘tdi; qo‘lda sanalgan real aniqlik tekshirilmagan.

## 2026-12-26 · Chiziqdan o‘tishni tasdiqlash

Birinchi ikki kuzatuv orasida o‘tgan transport uchinchi kuzatuvda yangi tomonda qolsa, bir marta sanaladi. Chiziq atrofidagi 3 piksellik tebranish hisobga olinmaydi. Masalan, −6, +6, +8 siljishlari bitta o‘tish beradi. 56% chiziqda saqlangan 210 kadrdan yana 7 ta o‘tish chiqdi, 2 tasi yuqoriga.

Tekshirish uchun `node --test test_crossing.mjs && python -m unittest test_tracker` buyrug‘ini bajaring. Jadvalda tasdiqlangan kadr ko‘rsatiladi. Namuna qo‘lda belgilanmagan. Tur noto‘g‘ri aniqlansa yoki obyekt berkilsa, iz uzilishi mumkin.

## 2026-12-22 · Amaliy sinov

Chiziqni tanlang. Har ikki yo‘nalishni qo‘lda sanab kiriting. Model bilan mutlaq farqni ko‘ring va taqqoslashni CSV faylga saqlang.

Brauzerda 320, 390 va 1 300 px kengliklarda sinov o‘tdi. Model qayta o‘qitilmadi.
