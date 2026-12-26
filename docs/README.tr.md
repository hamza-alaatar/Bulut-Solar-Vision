# Bulut Solar Vision (Türkçe)

[English README](../README.md)

ESP32'ye bağlı dört sabit ışık sensörünü izleyen ve 36 modüllük sanal güneş çiftliğini ışığa göre döndüren yerel uygulama. Arayüz İngilizce, geliştirme belgeleri Türkçedir.

**Durum:** Uygulama tamamlandı. Firmware 0.4.0 (dört LDR, servo, Wi-Fi, telemetri) gerçek kartta çalıştı; 0.5.0 ile gelen ortam ışığı kalibrasyonu ve güç kartları yalnızca yazılım testinden geçti. Tek fiziksel servoyu ESP32 kendisi yönetir, uygulama ona komut göndermez.

## İki sürüm

| | [Herkese açık demo](https://hamza-alaatar.github.io/Bulut-Solar-Vision/) | Yerel uygulama |
|---|---|---|
| Veri | Yalnızca SIMULATION | ESP32'den LIVE veya SIMULATION |
| Başlatma | Bağlantıyı aç | `start.cmd` |
| ESP32 bağlantısı | Bu derlemede yok | Yerel ağda WebSocket |
| İnternetsiz | Çalışmaz | İlk kurulumdan sonra çalışır |

İkisi aynı koddan derlenir. Demo telefon ve tablette de açılır; içindeki bütün değerler simülasyondur.

## Başlatma

`start.cmd` dosyasına çift tıkla. Terminalden:

```powershell
.\start.cmd
```

Tarayıcı `http://localhost:4173/` adresinde açılır. Node.js 26 LTS gerekir; `start.cmd` onu PATH'te, bulamazsa `%USERPROFILE%\nodejs` içinde arar. İlk kurulum internet ister, sonrası istemez. Kaynak kod değiştiyse uygulama açılışta yeniden derlenir.

## Durdurma

Açılan siyah pencerede `Ctrl+C`'ye bas veya pencereyi kapat.

## Bölümler

| Bölüm | İçerik |
|---|---|
| Overview | Çiftlik, Panel Power ve Predicted Power, ışık düzeyi, denge, takip durumu, yön, sensörler, canlı grafik |
| Sensors | Dört sensörün dağılımı, ayrı geçmişleri, sinyal denetimleri, göreli kalibrasyon |
| Control | Follow Light ve Manual View, açı ve yön seçimi, hassasiyet, ölü bant, hız |
| Configuration | Bağlantı, sensör yönü ve kalibrasyon, takip ve açı sınırları, referans panel gücü, 3D görünüm |
| Analytics | Oturum özeti, güç karşılaştırma grafiği, altı geçmiş grafiği, veri akışı, ışık yönü dağılımı, olaylar, CSV dışa aktarma |
| Presentation | Tam ekran sinematik sunum |

## Güç tahmini

Overview'daki iki kart, 400 W'lık sanal bir referans panel için dört LDR'den hesaplanan iki tahmindir. Prototip elektrik ölçmez. Panel gücü Configuration > Tracking > "Reference panel" altında değişir. Formüller: [Güç modeli](power-model.md).

## Simülasyon

Overview'daki "Simulated light" kartında dokuz, Control sayfasında on üç senaryo var. Işığı elle taşımak için pusuladaki turuncu noktayı sürükle; yüksekliği yanındaki yay ayarlar.

## Sunum

Presentation sayfasındaki **Enter Presentation** düğmesine veya her sayfada `P` tuşuna bas.

| Tuş | İşlev |
|---|---|
| `Space` | Kamera hareketini durdurur, sürdürür |
| `R` | Kamerayı sabit genel görünüme alır |
| `1` – `5` | Çiftlik, panel, alçak açı, kuş bakışı, sensörler |
| `←` `→` | Önceki, sonraki çekim |
| `Esc` | Sunumdan çıkar |

Düğmeler fareyi oynatınca görünür, 3 saniye sonra kaybolur.

## 3D görünüm

- **Kamera:** Sürükle: döndür. Tekerlek: yakınlaş. Sağ tuşla sürükle: kaydır. Sağ üstteki düğmeler hazır görünümlere geçer, son düğme başa döner. Kamera simgesi sinematik kamerayı açıp kapatır.
- **Panellerin önüne geçme:** Paneller kameraya sırtını dönünce "Face the panels" düğmesi parlar. Kamera kendiliğinden dönmez; istersen Configuration > 3D view > "Camera follows the panels" ile aç.
- **Tracker seçimi:** Bir panele tıkla, sonra odaklanma düğmesine bas.
- **Panel sayısı ve kalite:** Configuration > 3D view. Varsayılan 18 tracker, 36 modül.
- **60 FPS için:** Windows'ta Settings > System > Display > Graphics altından tarayıcıyı "High performance" yap. Aksi halde Intel GPU kullanılabilir.

## ESP32'yi bağlama

ESP32 yerel Wi-Fi ağına bağlanır. Adresini Serial Monitor yazar; uygulamaya o adres girilir. Kısa rehber uygulamanın içinde: Configuration > Connection. Yükleme, kontrol listesi ve sorun giderme: [Gerçek donanım testi](hardware-test.md).

## Geliştirme komutları

| Komut | İşlev |
|---|---|
| `npm run dev` | Anında yenilenen geliştirme sunucusu, `http://127.0.0.1:5173/` |
| `npm run typecheck` / `npm run lint` | Tip ve kod kuralları denetimi |
| `npm test` | Birim testleri |
| `npm run build` | Üretim derlemesi (`dist/`) |
| `npm run test:e2e` | Kurulu Chrome ve Edge ile tarayıcı testleri. Önce `npm run build` gerekir |
| `npm run build:demo` | Herkese açık demonun derlemesi (`dist-demo/`) |
| `npm run preview:demo` | Demo derlemesini `http://127.0.0.1:4190/Bulut-Solar-Vision/` adresinde gösterir |
| `npm run test:demo` | Demonun dokuz ekran boyutunda tarayıcı testleri. Önce `npm run build:demo` gerekir |
| `npm run screenshot` | Ekran görüntülerini `docs/reports/final/` klasörüne kaydeder |
| `node tools/fake-device.mjs` | Donanımsız LIVE denemesi için sahte cihaz, `127.0.0.1:8181` |

`npm` bulunamazsa yeni bir terminal aç; PATH değişikliğini yalnızca yeni terminaller görür.

## Belgeler

- [Mimari](architecture.md)
- [Telemetri protokolü v1](protocol-v1.md)
- [Gerçek donanım testi](hardware-test.md)
