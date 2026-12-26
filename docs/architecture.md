# Mimari

Tamamlanan uygulamanın mimarisi. 25 Aralık 2026'da firmware'e tek bir fiziksel servo eklendi (GPIO 25, LDR1 ve LDR2). ESP32 onu kendisi yönetir; açısı telemetride yoktur, uygulama onu bilmez ve ona komut göndermez.

## Sistem davranışı

Donanım ESP32, **sabit duran** dört LDR, dört gerilim bölücü ve bir servodur. ESP32 yerel Wi-Fi ağına bağlanır ve adresini yönlendiriciden alır; internet gerekmez. ESP32 okumaları yayınlar, bütün panel hareketini tarayıcı hesaplar.

```
4 sabit LDR ─► ESP32 ─► Wi-Fi telemetri ─► Tarayıcı ─► ışık analizi ─► hedef açı ─► 18 tracker
```

- Tarayıcı cihaza komut göndermez.
- Sanal açılar **görelidir**, coğrafi yön değildir.
- Aynı dengesizlik her zaman aynı hedef açıyı verir. Işık bir yanda kaldıkça paneller o açıda durur, dönmeye devam etmez.
- Işık dengelendiğinde sanal paneller yerinde kalır, merkeze dönmez. Tek istisna veri kaynağının değişmesidir: simülasyondan kalan bir açı LIVE yazısının altında durmasın diye çiftlik başlangıç yönüne döner. Geçersiz, doygun, karanlık veya bayat veri de paneli hareket ettirmez.
- Sanal azimut sınırı ±10° ile ±180° arasında ayarlanır. Manual View ve simüle güneş tam daireyi kullanır.

## Teknoloji

React, TypeScript, Vite, Three.js, React Three Fiber, Drei, Zustand, Zod, uPlot, CSS Modules, Vitest, Playwright. Sunucu Node.js'in kendi `http` modülüdür. Sürümler `package.json` içinde sabittir.

## Katmanlar

| Klasör | Sorumluluk |
|---|---|
| `app/src/core` | Protokol, oturum, geçmiş, takip matematiği, bağlantı, oturum kaydı ve CSV. React ve Three.js kullanamaz; ESLint denetler |
| `app/src/simulation` | Belirlenimci simülasyon senaryoları |
| `app/src/state` | Zustand deposu ve kayıtlı ayarlar |
| `app/src/scene` | Tek ve kalıcı 3D canvas |
| `app/src/features`, `ui`, `styles` | Bölümler, ortak bileşenler, tasarım değerleri |
| `contracts/fixtures` | Firmware ile paylaşılan test verisi |
| `tools` | Başlatıcı, yerel sunucu, sahte cihaz |

LIVE ve SIMULATION aynı yoldan geçer: metin → doğrulama → sıra denetimi → ışık analizi → geçmiş. Kaynak bilgisini mesaj değil, bağlantı nesnesi belirler; bir paket kendini LIVE ilan edemez.

## Takip matematiği

Kalibre edilmiş `n` değerleriyle:

```
yatay hata = (sağ − sol) / (sağ + sol)        pozitif: sağdaki sensörler daha aydınlık
dikey hata = (üst − alt) / (üst + alt)        pozitif: üstteki sensörler daha aydınlık
```

- Ölü bant histerezislidir: varsayılan ayarda hareket 0,04 üstünde başlar, 0,014 ve altında durur. Eşik arayüzden 0,01 ile 0,20 arasında değişir.
- Düşük ışık, tam doygunluk veya eksik sensör varsa yön `null` olur ve panel bekler.
- Yalnızca `Connected` durumundaki veri hareket ettirir. Son paketten 500 ms sonra paneller durur.
- Bütün eşikler ve kalibrasyon değerleri **başlangıç varsayımıdır**, prototipte ölçülmedi (`verified: false`).

### Dengesizlikten açıya: bir model, ölçüm değil

LDR farkı mutlak güneş açısını vermez. Sensörler sabit olduğu için hedef, yalnızca farkın büyüklüğünden orantılı olarak bulunur (`directionModel.ts`):

```
hedef = karşı yön + dengesizlik × hassasiyet / 0,6 × sınıra kalan aralık
```

| Yatay dengesizlik | Azimut (±90° sınır, hassasiyet 1) |
|---|---|
| ölü bandın içinde | değişmez |
| 0,3 | 45° |
| 0,6 ve üstü | 90°, yani sınır |

- "Karşı yön" azimut 0°, yükseklik 48°'dir. Bir eksende fark yoksa o eksen son açısını korur.
- Hedef gürültüyle oynamaz: paneller vardıktan sonra yeni hedef ancak 1,5°'den fazla uzaklaşırsa izlenir.
- Işık ölü banda girince paneller durur. Bu yüzden ışık tam karşıya geldiğinde paneller birkaç derece yanda kalabilir; simülasyonda 6–7° ölçüldü.
- 0,6 değeri ve doğrusal oran **varsayımdır**, gerçek LDR'lerle ölçülmedi. Sonuç yön göstermek içindir, hassas açı değildir.
- Hız varsayılan olarak en çok 30°/s'dir.

### Göreli kalibrasyon

Kullanıcı dört sensörü karanlıkta ve eşit ışıkta birer kez kaydeder. Bu yalnızca sensörler arasındaki farkı giderir; lux veya ışınım üretmez. Kayıt, yapıldığı kaynağa (LIVE veya SIMULATION) aittir ve diğerine uygulanmaz.

### Sağ ve sol

"Sol üst" etiketi sensör kartına önden mi arkadan mı bakıldığına göre ters döner. Bunu `sensorView` ayarı belirler:

| Ayar | LDR 1 sol üstte görünür | Sağdaki ışıkta azimut |
|---|---|---|
| `front` (geçici varsayılan) | Önden, sensörlere bakarken | Azalır |
| `behind` | Sensörlerin arkasından bakarken | Artar |

Varsayılan kamera panellere önden bakar. Bu yüzden `front` ayarında soldaki ışık panelleri ekranda sola, sağdaki ışık sağa döndürür. Ayar yalnızca sanal harekete uygulanır; hata formülü ve ortak test verisi değişmez.

## Koordinatlar

+Y yukarı, −Z sensörlerin baktığı yöndür. Kodda azimut 0° bu yöndür ve yukarıdan bakınca saat yönünde artar. Yükseklik 0° iken panel diktir, 90° iken yatıktır.

Sanal pusula sensörlerin önüne **güney** der (`headingOf`), çünkü kuzey yarımküredeki güneş çiftlikleri güneye bakar. Arayüzde ve CSV'de açılar bu pusulaya göredir: kuzey 0°, doğu 90°, güney 180°, batı 270°. Bu bir gösterim kuralıdır, gerçek yönü ölçen bir donanım yoktur.

## Sahne

Varsayılan düzen 3 × 6 = 18 tracker, tracker başına 2 modül. 12 × 2 ve 12 × 3 düzenleri Configuration'dan seçilir, tanımları `farmLayout.ts` içindedir. Bütün tracker'lar tek bir ortak açıyı okur, bu yüzden birbirinden kayamaz. Direk aralığı panel köşegeninden büyüktür; paneller hiçbir açıda çarpışmaz.

```
Temel ─► Sabit kolon ─► Azimut ekseni ─► Yükseklik ekseni ─► Taşıyıcı çerçeve ─► Modüller
```

| Parça | Görev |
|---|---|
| `trackerRig.ts` | Eksenlerin ve aktüatörün kinematiği |
| `geometry/`, `materials/` | Kodla üretilen geometri ve malzemeler. Resim veya HDRI dosyası yoktur |
| `objects/` | Örneklenmiş (instanced) çiftlik, dört LDR'li sabit sensör istasyonu, kabin, hatlar, pusula, ışık göstergesi, arka plan |
| `FarmScene.ts` | Işıklar ve sahnenin güncellenmesi. Gölge yalnızca güneş veya paneller hareket edince yeniden çizilir |
| `RenderPipeline.ts` | HDR çizim → temas gölgesi → bloom → ACES ton eşleme |
| `camera.ts`, `CameraDirector.tsx` | Hazır görünümler, geçişler, sınırlar. Her sayfada kartların boş bıraktığı alana göre kadraj. Kamera, kullanıcı açmadıkça kendiliğinden hareket etmez |
| `tour.ts` | Sinematik kameranın açılışı ve beş çekimi. Her çekim panellerin o anki yönüne göre planlanır |
| `LabelLayer.ts` | Etiketlerin yeri ve çakışma denetimi |
| `quality.ts` | Ultra, High, Balanced, Light ve yavaş cihazda önce çözünürlük, sonra düzey düşürme |
| `FarmPlan.tsx` | Çiftliğin üstten çizimi. WebGL 2 yoksa veya cihaz 3D için fazla yavaşsa görünür |

**Hareket:** Takip matematiğinin bulduğu açı, kritik sönümlü bir yayla izlenir. Paneller yumuşak hızlanır ve yaklaşık yarım saniyede durur. Sonuç kare hızından bağımsızdır.

**Işık yönü:** Simülasyonda ışığın konumu bilinir ve "Simulated light" olarak gösterilir. LIVE'da yalnızca LDR farkından tahmin edilen göreli yön vardır ve öyle etiketlenir. Hatlar ve kabin kavramsal görseldir, ölçülen bir elektrik dağıtımını göstermez.

## Simülasyon

On üç senaryo `scenarios.ts` içindedir ve aynı girdiyle hep aynı sonucu verir. `virtualSun.ts` ışığın konumunu, bundan da dört LDR okumasını üretir; okumalar LIVE ile aynı yoldan geçer. Bir gün 90 saniye gündüz ve 7 saniye gecedir. Pusuladan sürüklenen ışık "Moving light" senaryosunu "Custom" konumuna alır. LIVE seçiliyken ışık sürüklenemez.

## Analytics

`SessionRecorder` her kabul edilen paketi, uygulamanın o anda hesapladığı yön ve panel açısıyla birlikte saklar. Hiçbir değeri yeniden hesaplamaz veya tamamlamaz. En çok 36.000 paket (20 Hz'de 30 dakika) ve 400 olay tutar, eskiler silinir. Kaynak değişince kayıt sıfırlanır; LIVE ve SIMULATION aynı kayda karışmaz.

| Değer | Tanım |
|---|---|
| Connection | Gözlenen sürede verinin güncel olduğu pay |
| Packet loss | Sıra numarasındaki boşluklardan bulunan kayıp |
| Illumination | Dört sensörün göreli ortalaması. Lux değildir |
| Response time | Tahmini ışık yönü değiştikten sonra panellerin ona 2° yaklaşmasına kadar geçen süre, ortanca. Sanal panellerin süresidir |
| Facing the light | Panellerin tahmini ışığa 5°'den yakın olduğu okumaların payı. Türetilmiş puandır |

CSV'nin her satırında kaynak yazar. Ondalık ayracı nokta veya virgül seçilir.

## Güç modeli

`core/power/powerModel.ts` dört sensörün göreli ortalamasından iki tahmin üretir: Panel Power ve Predicted Power. Kayıtta yalnızca ışık saklanır; grafik ve CSV gücü ondan hesaplar, bu yüzden panel gücü değişince bütün oturum yeniden çizilir. Veri güncel değilse kartlar değer göstermez. Formüller ve varsayımlar: [Güç modeli](power-model.md).

## Presentation

Sunum aynı canvas'ı kullanır; veri, takip ve paneller değişmeden çalışır, yalnızca kamera ve üstteki yazılar farklıdır. Kamera hareketi hiçbir zaman veri üretmez. Kaynak etiketi (LIVE veya SIMULATION) her çekimde görünür.

## Bağlantı önerileri

`linkAdvice.ts` bağlantı durumunu bir başlığa ve yapılacak adımlara çevirir. Overview ve Configuration aynı metni gösterir.

## Arayüz

Sahne bütün pencereyi kaplar, kartlar üstünde yüzer. Bölüm adresin `#` kısmındadır (`#/configuration/sensors` gibi), canvas bölüm değişince yeniden kurulmaz.

- **İki hız:** React yalnızca 10 Hz'lik depo yenilemesiyle çizilir. Pusula ve sayılar ortak bir kare döngüsünde (`ui/motion.ts`) doğrudan DOM'a yazılır; 20 Hz veri akışı arayüzü yeniden çizdirmez.
- **Sıkışık düzen:** 820 pikselden kısa veya 1500 pikselden dar pencerede kartlar küçülür. Aynı eşik `camera.ts` içinde de vardır.
- **Küçük ekran:** 1200 pikselden dar pencerede sahne üstte (yatay telefonda ortada), kartlar altında veya yanında kayar; bölümler alt çubuğa iner. Sahneyi göstermeyen sayfalarda 3D çizim durur, hesap sürer.
- **Azaltılmış hareket:** İşletim sistemi ayarı açıksa değerler ve kamera geçişsiz değişir.
- **WebGL yoksa** kartlar, grafik ve ışık takibi çalışmayı sürdürür.

## Herkese açık demo

`vite.demo.config.ts` aynı kaynaktan ikinci bir sürüm derler: `dist-demo/`. `edition.ts` içindeki `PUBLIC_DEMO` sabiti derleme sırasında yazılır; LIVE kaynağı ve WebSocket kodu bu pakete hiç girmez, kayıtlı bir LIVE ayarı yok sayılır. Sayfanın içerik politikası `connect-src 'self'` olduğu için tarayıcı da başka adrese bağlanmaz. `.github/workflows/pages.yml` her `main` güncellemesinde denetimleri çalıştırır ve demoyu GitHub Pages'e koyar. Yerel uygulama bu dosyaları kullanmaz.

## Güvenlik

- Sunucu yalnızca `127.0.0.1` dinler ve yalnızca `dist/` klasörünü sunar.
- İçerik güvenliği politikası harici adreslerden kod, stil, yazı tipi ve görsel yüklenmesini engeller. Yalnızca `ws:` bağlantısına izin verir.
- Telemetri şifresizdir (`ws://`). Yalnızca güvenilen yerel ağda kullanılmalıdır.
- Wi-Fi parolası tarayıcı koduna ve git'e girmez, yalnızca `secrets.h` içindedir.
