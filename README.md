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

Birinchi ikki kuzatuv orasida o‘tgan transport uchinchi kuzatuvda yangi tomonda qolsa, bir marta sanaladi. Chiziq atrofidagi 3 piksellik tebranish hisobga olinmaydi. Masalan, −6, +6, +8 siljishlari bitta o‘tish beradi. 56% chiziqda saqlangan 210 kadrdan yana 7 ta o‘tish chiqdi, 2 tasi yuqoriga.

Jadvalda tasdiqlangan kadr ko‘rsatiladi. Namuna qo‘lda belgilanmagan. Tur noto‘g‘ri aniqlansa yoki obyekt berkilsa, iz uzilishi mumkin.

```bash
node --test test_crossing.mjs && python -m unittest test_tracker
```
