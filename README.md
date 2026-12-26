<p align="center">
  <img src="docs/images/cover.jpg" alt="Bulut Solar Vision: a virtual solar farm that follows real light" width="100%">
</p>

<h1 align="center">Bulut Solar Vision</h1>

<p align="center">
  An ESP32 measures light with four sensors. A 3D solar farm in the browser turns towards it, in real time.
</p>

<p align="center">
  <a href="https://hamza-alaatar.github.io/Bulut-Solar-Vision/"><img alt="Open the live demo" src="https://img.shields.io/badge/LIVE_DEMO-Open_in_your_browser-F5A93B?style=for-the-badge&labelColor=12161F"></a>
  <br><sub><b><a href="https://hamza-alaatar.github.io/Bulut-Solar-Vision/">hamza-alaatar.github.io/Bulut-Solar-Vision</a></b><br>Runs on phones, tablets and computers. Simulated light, no hardware connected.</sub>
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-2FD3E6?logo=react&logoColor=white&labelColor=12161F">
  <img alt="TypeScript 6" src="https://img.shields.io/badge/TypeScript-6-3B6BF0?logo=typescript&logoColor=white&labelColor=12161F">
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-WebGL-2FD3E6?logo=threedotjs&logoColor=white&labelColor=12161F">
  <img alt="ESP32" src="https://img.shields.io/badge/ESP32-Arduino-F5A93B?logo=espressif&logoColor=white&labelColor=12161F">
  <img alt="Runs offline" src="https://img.shields.io/badge/runs-offline-3B6BF0?labelColor=12161F">
</p>

<p align="center">
  <a href="https://hamza-alaatar.github.io/Bulut-Solar-Vision/">Live demo</a> ·
  <a href="#two-ways-to-run-it">Two ways to run it</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#hardware">Hardware</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#power-model">Power model</a> ·
  <a href="#big-data-connection">Big Data</a> ·
  <a href="#limitations">Limitations</a> ·
  <a href="docs/README.tr.md">Türkçe</a>
</p>

---

## Overview

Bulut Solar Vision is a small IoT prototype with a full monitoring application on top.

- **On the desk:** an ESP32 reads four light sensors 50 times per second and turns one small servo towards the brighter side, without needing a network.
- **In the browser:** the same readings arrive 20 times per second over a WebSocket. The application estimates where the light comes from and turns 36 virtual solar modules on 18 trackers to face it.

No hardware at hand? The built-in simulation has 13 light scenarios and uses the same data path as the real device.

<p align="center">
  <img src="docs/images/tracking.gif" alt="The virtual solar farm turning as a simulated light circles it" width="100%">
  <br><sub>The farm follows a simulated light through all four directions. Recorded from the running application in SIMULATION mode, played at 5× speed.</sub>
</p>

## Two ways to run it

| | [Public demo](https://hamza-alaatar.github.io/Bulut-Solar-Vision/) | Local application |
|---|---|---|
| **Purpose** | Try the interface | Monitor a real ESP32, or simulate |
| **Start** | Open the link | Run `start.cmd`, see [Quick start](#quick-start) |
| **Data** | SIMULATION only | LIVE from the ESP32, or SIMULATION |
| **ESP32 connection** | Not included in this build | WebSocket on your own network |
| **Runs on** | GitHub Pages | Your computer, `http://localhost:4173/` |
| **Without internet** | No | Yes, after the first installation |

Both are built from the same code and show the same six pages, scenarios, charts and power formulas. The public demo never contacts devices on a visitor's network: the connection code is not part of its build, and the security policy of the page blocks it as well. **Every reading in the demo is simulated.**

On small screens the farm moves above the cards and the pages to a bar at the bottom. The render quality adapts to the device. If a browser has no WebGL 2, or draws the 3D view far too slowly, the farm is drawn from above instead and everything else keeps working.

<p align="center">
  <img src="docs/images/mobile.jpg" alt="The demo on a phone: overview, control and analytics" width="100%">
  <br><sub>The public demo at 390 × 844 pixels.</sub>
</p>

## Screenshots

All images show the running application in SIMULATION mode.

| Overview | Analytics |
|---|---|
| ![Overview dashboard with the 3D farm, sensors and power cards](docs/images/overview.jpg) | ![Analytics page with session figures and history charts](docs/images/analytics.jpg) |
| **3D solar farm** | **Presentation mode** |
| ![3D solar farm with the cards hidden](docs/images/solar-farm.jpg) | ![Fullscreen presentation mode](docs/images/presentation.jpg) |

<p align="center">
  <img src="docs/images/power-comparison.jpg" alt="Power comparison chart: Panel Power and Predicted Power over time" width="100%">
  <br><sub>Power comparison in the "Passing clouds" simulation: two calculated estimates for one virtual 400 W panel.</sub>
</p>

## Features

| Page | What it does |
|---|---|
| **Overview** | 3D farm, light level, balance, tracking state, compass, live sensor chart, two power estimates |
| **Sensors** | Four-quadrant light map, history per sensor, saturation and low-light checks, relative calibration |
| **Control** | Follow Light or Manual View, angles, compass presets, sensitivity, deadband, speed |
| **Analytics** | Session figures, power comparison, six history charts, data stream, event log, CSV export |
| **Configuration** | Device address with a connection guide, sensor mapping, angle limits, reference panel, render quality |
| **Presentation** | Fullscreen camera tour with keyboard control, always marked LIVE or SIMULATION |

- **Procedural 3D scene.** Geometry, materials and sky are generated in code. There are no model, texture or HDRI files.
- **Stable tracking.** A constant imbalance between the sensors gives one constant angle, never endless rotation. Panels hold their position in even light, in darkness, when all four sensors are saturated and when data is late.
- **Offline.** After the first installation the application needs no internet connection, CDN or cloud service.

## Quick start

You need [Node.js 26](https://nodejs.org). The application was developed and tested on Windows 11 with Chrome and Edge.

```powershell
git clone https://github.com/hamza-alaatar/Bulut-Solar-Vision.git
cd Bulut-Solar-Vision
.\start.cmd
```

`start.cmd` installs the dependencies once, builds the application and opens `http://localhost:4173/`. The first start uses SIMULATION mode, so no hardware is needed. Press `Ctrl+C` in the console window to stop it.

<details>
<summary><b>Run it with npm instead</b></summary>

```bash
npm ci
npm run build
node tools/serve.mjs
```

Then open `http://localhost:4173/`. GitHub Actions runs the unit tests and builds the demo on Linux. The local server itself has only been tested on Windows.

</details>

If the 3D view is slow on a laptop with two graphics cards, set your browser to "High performance" under Windows Settings > System > Display > Graphics, or lower the quality in Configuration > 3D view.

## Hardware

| Part | Quantity | Note |
|---|---|---|
| ESP32 WROOM development board | 1 | Arduino board "ESP32 Dev Module" |
| LDR light sensor | 4 | Fixed, they do not move with the servo |
| 10 kΩ resistor | 4 | One voltage divider per LDR |
| Positional servo | 1 | Optional. The application works without it |
| Regulated servo supply | 1 | Do not power the servo from the 3V3 pin |

### Pin connections

| Signal | Position | GPIO |
|---|---|---|
| LDR 1 | Top left | 34 |
| LDR 2 | Top right | 35 |
| LDR 3 | Bottom left | 32 |
| LDR 4 | Bottom right | 33 |
| Servo signal | | 25 |

Wire each sensor as `3V3 → LDR → GPIO → 10 kΩ → GND`, so that more light gives a higher reading. Never use 5 V here, it damages the pins. Connect the ground of the servo supply to the ground of the ESP32.

### Firmware

1. In the Arduino IDE, install the board package **esp32 by Espressif Systems**, version 3.3.8. No extra libraries are needed.
2. Copy `firmware/sensor_node/secrets.example.h` to `secrets.h` in the same folder and enter your Wi-Fi name and password. The network must be 2.4 GHz. Git ignores `secrets.h`.
3. Open `firmware/sensor_node/sensor_node.ino`, select **ESP32 Dev Module** and your port, then press **Upload**.
4. Open the Serial Monitor at 115200 baud, press **EN** on the board and note the line `IP ADDRESS`.
5. In the application, open **Configuration > Connection**, enter that address and press **Connect**. The computer must be on the same network.

Serial commands for the servo:

| Key | Effect |
|---|---|
| `S` | Track the light |
| `X` | Stop |
| `C` | Go to the centre and stop tracking |
| `B` | Record the normal room light, about 5 seconds. The servo returns to the centre whenever this light comes back |

The servo stays between 20° and 160°.

Test checklist and troubleshooting: [docs/hardware-test.md](docs/hardware-test.md) (Turkish).

## How it works

```mermaid
flowchart TB
  LDR["4 light sensors"] --> ADC["ESP32<br/>50 Hz sampling, filtering"]
  ADC --> SERVO["Servo control<br/>LDR 1 and LDR 2"]
  ADC --> WS["WebSocket<br/>20 packets per second"]
  WS --> CHECK["Browser<br/>validation, sequence check"]
  SIM["Simulation<br/>13 scenarios"] --> CHECK
  CHECK --> LIGHT["Light analysis"]
  LIGHT --> REC["Session recorder<br/>30 minutes"]
  LIGHT --> FARM["3D farm<br/>18 trackers"]
  LIGHT --> POWER["Power cards"]
  REC --> CHARTS["Charts, power comparison<br/>CSV export"]
```

The servo and the virtual farm are **two independent outputs** of the same sensor data. The browser never sends commands to the ESP32, and the servo angle is not part of the telemetry, so the two are not expected to show the same angle.

### LIVE and SIMULATION

| | LIVE | SIMULATION |
|---|---|---|
| Source | ESP32 over the local network | Deterministic scenarios in the browser |
| Validation and tracking | Same code | Same code |
| Light direction | Estimated from the four sensors | Same estimate. Scenarios with a sun also show its true position |
| When data stops | Panels hold, the status shows the reason | Can be shown with the "Connection loss" scenario |

The application never switches from LIVE to SIMULATION on its own.

### WebSocket telemetry

The ESP32 publishes JSON on `ws://DEVICE_IP/ws`. `http://DEVICE_IP/api/v1/sensors` returns the latest packet for a quick check.

```json
{
  "v": 1, "type": "telemetry", "boot": "device-001", "seq": 120, "up": 6000,
  "ldr": [850, 320, 790, 310], "status": "OK", "faults": []
}
```

Every packet is validated against a schema. Sequence numbers reveal lost, repeated and late packets, and a new `boot` value reveals a restart. Panels stop when the last packet is older than 500 ms, and the browser reconnects on its own. The connection is not encrypted, so use it only on a network you trust.

Full specification: [docs/protocol-v1.md](docs/protocol-v1.md) (Turkish).

## Power model

> [!IMPORTANT]
> **Both power values are calculated, not measured.** The prototype has no voltage or current sensor, and an LDR does not measure irradiance. The values belong to one virtual reference panel, 400 W by default.

`G` is the calibrated mean of the four sensors, limited to 0–1. `Pr` is the rated power.

| Value | Formula | Meaning |
|---|---|---|
| **Panel Power** | `Pr × G` | Power in direct proportion to light |
| **Cell temperature** | `T = 25 + (45 − 20) / 0.8 × G` | Approximation in °C, assuming 25 °C air |
| **Predicted Power** | `Pr × G × (1 − 0.005 × (T − 25))` | The same light, corrected for the warmer cell |

| Relative light | Panel Power | Predicted Power |
|---|---|---|
| 25 % | 100 W | 96 W |
| 50 % | 200 W | 184 W |
| 100 % | 400 W | 338 W |

The prediction is a fixed mathematical formula, **not a trained machine learning model**. The difference between the two values is the gap between two estimates, not a measured error. When data is missing or old, the cards show no value.

Assumptions in detail: [docs/power-model.md](docs/power-model.md) (Turkish).

## Analytics

- **Power comparison:** both estimates over time, with relative light and the difference between them.
- **History:** sensors, illumination, imbalance, telemetry rate, and the azimuth and elevation of the panels and the estimated light.
- **Session figures:** connection quality, packet loss, illumination and response time of the virtual panels.
- **Event log:** saturation, low light, lost connections and finished turns.
- **Data stream:** packets and sensor values received so far, current data rate and the theoretical daily volume.
- **CSV export:** readings and events. Every row names its source, LIVE or SIMULATION.

The recorder keeps the last 30 minutes in the browser's memory. Nothing is uploaded.

## Big Data connection

The project was made for an undergraduate Big Data course. **It is not a Big Data system itself.** It is the small end of one: data acquisition, preprocessing at the edge, stream validation and live visualization.

| Devices | Sensor values per day (theoretical) |
|---|---|
| 1 | 6,912,000 |
| 1,000 | 6.912 billion |

<sub>4 values × 20 packets per second × 86,400 seconds. Calculated, not recorded.</sub>

The academic reference is Arias and Bae (2021), who predict photovoltaic power from historical weather and production data with MapReduce, clustering of similar days and decision trees. This project takes the temperature correction from that paper and nothing else. Their prediction results say nothing about the accuracy of this prototype.

| Built here | Not built, a possible next step |
|---|---|
| Edge filtering on the ESP32 | Message broker such as Apache Kafka |
| Validated live stream over WebSocket | Distributed processing such as Apache Spark |
| Bounded session history and CSV | Long-term storage |
| Fixed power formula | Trained model with real irradiance, weather and power data |

> Arias, M. B., & Bae, S. (2021). *Solar Photovoltaic Power Prediction Using Big Data Tools.* Sustainability, 13(24), 13685. [doi.org/10.3390/su132413685](https://doi.org/10.3390/su132413685)

## Technology

| Area | Tools |
|---|---|
| Interface | React, TypeScript, Vite, CSS Modules |
| 3D | Three.js, React Three Fiber, Drei |
| State and validation | Zustand, Zod |
| Charts | uPlot |
| Local server | Node.js `http` module, listens on `127.0.0.1` only |
| Public demo | GitHub Pages, built by GitHub Actions |
| Firmware | Arduino C++ for ESP32, `esp_http_server`, LEDC |
| Tests | Vitest, Playwright with Chrome and Edge |

<details>
<summary><b>Project structure</b></summary>

```
app/src/core         protocol, session, tracking, power model, recorder
app/src/simulation   deterministic light scenarios
app/src/scene        3D farm, camera, materials, rendering
app/src/features     pages and cards
app/tests            unit and browser tests
contracts/fixtures   test packets shared with the firmware
firmware/sensor_node ESP32 sketch
tools                launcher, local server, fake device
docs                 architecture, protocol, power model, hardware test
```

</details>

<details>
<summary><b>Development commands</b></summary>

| Command | Purpose |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm test` | Unit tests |
| `npm run build` | Production build |
| `npm run test:e2e` | Browser tests with the installed Chrome and Edge, after a build |
| `npm run build:demo` | Public demo in `dist-demo/`, without the ESP32 connection |
| `npm run preview:demo` | Shows that build on `http://127.0.0.1:4190/Bulut-Solar-Vision/` |
| `npm run test:demo` | Browser tests of the demo on nine screen sizes |
| `node tools/fake-device.mjs` | Fake device on `127.0.0.1:8181` to try LIVE mode without hardware |

</details>

Architecture and tracking mathematics: [docs/architecture.md](docs/architecture.md) (Turkish).

## Limitations

- **Relative light only.** LDR readings are not lux, irradiance or electrical power.
- **Relative direction only.** Four fixed sensors cannot give an absolute sun position or a geographic heading.
- **Hardware testing is partial.** Firmware 0.4.0 ran on a real board with four sensors, the servo and live telemetry: 999 packets in 50 seconds, none lost. Version 0.5.0 added the 20° to 160° limit, the room-light calibration and the return to the centre. These and the power cards have been tested in software only.
- **Uncalibrated defaults.** Thresholds and the step from imbalance to angle are model assumptions, not measurements.
- **Small scale.** One device, one browser session, no database.
- **Phones are emulated.** The small layouts were tested in desktop Chrome with phone screen sizes and touch, not on real phones.

## Project owner

**Hamza Alaatar**

Questions and bug reports are welcome as issues. Never post your `secrets.h` or Wi-Fi details there.

## License

Released under the [MIT License](LICENSE). The npm packages and the Arduino core are not part of this repository and keep their own licenses.
