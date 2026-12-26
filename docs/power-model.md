# Güç modeli

Uygulama, **sanal bir referans panel** için iki güç tahmini gösterir. İkisi de ölçüm değildir: prototipte gerilim veya akım sensörü yoktur ve LDR ışınım (W/m²) ölçmez.

| Değer | Formül |
|---|---|
| Göreli ışık `G` | Dört LDR'nin kalibre edilmiş ortalaması, 0 ile 1 arasında sınırlanır |
| Panel Power | `P = Pn × G` |
| Hücre sıcaklığı | `T = 25 + (45 − 20) / 0,8 × G` °C |
| Predicted Power | `P = Pn × G × (1 − 0,005 × (T − 25))`, 0 ile `Pn` arasında |
| Power difference | Panel Power − Predicted Power |

`Pn` panelin nominal gücüdür. Varsayılan 400 W'tır, Configuration > Tracking > "Reference panel" altında 100–800 W arasında değişir.

## Neden bu tahmin?

Işık artınca panel ısınır, ısınan hücre daha az güç verir. Bu yüzden güç, ışıkla tam orantılı artmaz.

Sıcaklık terimi ve 0,005 katsayısı ders makalesinden gelir: Arias ve Bae (2021), denklem 17, [10.3390/su132413685](https://doi.org/10.3390/su132413685). Makale bu denkleme hava tahminindeki sıcaklığı koyar. Prototipte sıcaklık sensörü olmadığı için hücre sıcaklığı burada ışıktan, yaygın NOCT kuralıyla hesaplanır.

Bu, sabit katsayılı bir hesaptır; eğitilmiş bir model değildir. Makalenin kümeleme ve karar ağacı adımları uygulamada yoktur.

| 400 W panel, ışık | Panel Power | Predicted Power | Fark |
|---|---|---|---|
| %25 | 100 W | 96 W | 4 W |
| %50 | 200 W | 184 W | 16 W |
| %75 | 300 W | 265 W | 35 W |
| %100 | 400 W | 338 W | 63 W |

## Varsayımlar

- Hava 25 °C, NOCT 45 °C, sıcaklık katsayısı °C başına −%0,5. Bu projede ölçülmemiştir. Katsayı makaledeki polikristal panel içindir; güncel panellerde kayıp genelde daha azdır.
- `G = 1`, panelin nominal gücünü verdiği standart ışık kabul edilir. LDR'nin tepkisi doğrusal olmadığı için bu bir model varsayımıdır.
- Fark, iki tahmin arasındaki farktır. Model hatası veya doğruluk ölçüsü değildir.

## Ne zaman değer gösterilmez?

| Durum | Kartlar |
|---|---|
| Veri 500 ms'den eski veya bağlantı yok | `—`, "No current data" |
| Bir okuma eksik veya geçersiz | `—`, "Sensor reading missing" |
| Bir sensör sınırda (doygun) | Değer kalır, "Sensor at its limit" yazar. Gerçek ışık daha güçlü olabilir |
| Karanlık | Sıfır veya sıfıra yakın |

Hesap yalnızca tarayıcıda yapılır. ESP32'ye veri gönderilmez, servo etkilenmez.

Kod: `app/src/core/power/powerModel.ts`. Testler: `app/tests/unit/power.test.ts`, `app/tests/e2e/power.spec.ts`.
