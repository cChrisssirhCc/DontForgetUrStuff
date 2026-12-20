# DontForgetUrStuff

DontForgetUrStuff is a cross-platform mobile reminder app for iOS and Android that helps air travelers remember their essential items before leaving for the airport. At the computed start time it starts a native, full-screen alarm and begins monitoring the user's location. Stopping the initial alarm acknowledges it but keeps the task monitoring. Three valid readings beyond 100 m start a vibration-only leave alarm; stopping that alarm ends the task.

> **Project status:** Initial Android demo. The core task flow works with manual flight entry and a manual travel-time estimate. Flight lookup, route ETA, and starting a task while the app is closed are not implemented yet.

## Demo walkthrough

1. Start the app and tap **Create task**.
2. Tap **Load example flight**. This fills a sample flight and sets the departure time so the alarm starts in about one minute.
3. In the **Permissions** card, enable Notifications, Location, and **Alarms & reminders**. **Full-screen alerts** are recommended so the alarm can take over a locked screen.
4. Tap **Create task**. Keep the app open; the app keeps the screen awake during the start window.
5. At the start time, the app records the current location, starts a foreground location service, and starts a full native alarm. The alarm rings on the alarm audio stream and displays the alarm screen.
6. Tap **Stop alarm** on the initial alarm screen. The alarm stops, but the task stays in `monitoring` and the app continues location monitoring. Open the task to see **Alarm stopped — waiting for departure**.
7. Tap **Demo: simulate leaving the area**. This sends three synthetic accurate locations about 111 m from the start and starts the vibration-only leave alarm.
8. Tap **Stop & finish** on the leave alarm. The task ends, the alarm stops, and location monitoring stops.
9. **End task** in the app is an explicit way to stop any active alarm and end the task early.
10. If the initial alarm was not stopped before moving beyond 100 m, it is replaced by the vibration-only leave alarm; stopping that alarm ends the task.
11. Open **History** to see every task, alarm stage, and outcome.

If the sample timing expires before you create the task, tap **Set start in ~1 min** again. The continuous alarm replaces the earlier 30-minute reminder cadence; there is no longer a periodic notification schedule.

## What the demo implements

- Manual flight number, date, departure airport, local departure time, airport time zone, and travel-time estimate.
- Airport-local departure time converted to UTC with IANA time-zone handling, including daylight-saving gaps.
- `T_start = T_departure - 3 hours - dT_onroute`.
- Native alarm scheduling through `react-native-alarm-scheduler`:
  - Android `AlarmManager` scheduling with a foreground ringing service and a full-screen, lock-screen alarm UI;
  - looped alarm-stream audio with volume enforcement, vibration, and explicit Stop/Open app controls;
  - the initial alarm is audible and its Stop action only acknowledges it; the task keeps monitoring;
  - beyond 100 m, a distinct vibration-only leave alarm starts (the initial alarm is replaced if it was still ringing);
  - stopping the leave alarm ends the task;
  - an in-app **End task** action stops any active alarm and ends the task early;
  - no 30-minute periodic reminder notifications.
- Location monitoring through `expo-location` and `expo-task-manager`:
  - baseline `P_org` recorded when monitoring begins;
  - background updates through an Android foreground service;
  - only fixes with accuracy ≤ 50 m count;
  - three consecutive valid fixes more than 100 m from the baseline start the vibration-only leave alarm; the task stays active;
  - stopping the leave alarm ends the task, cancels the alarm, and stops location monitoring.
- Manual cancellation before the start time, manual initial-alarm acknowledgement, manual leave-alarm stop, and explicit **End task**.
- SQLite persistence of task state, alarm phase (`initial`, `acknowledged`, `leave`), alarm mode (`audible` or `vibration_only`), baseline, confirmation count, and end reason.
- Recovery of the initial/leave alarm and location monitoring after an app restart where the operating system allows it. A task whose start time passed while the app was not running is marked as missed on the next launch.
- History of all tasks, alarm stage, alarm mode, and end reasons, stored locally.
- Demo helpers: sample flight, near-term start timing, and simulated movement.
- Permission guidance for Notifications, Location, Alarms & reminders, and Full-screen alerts.

## Known demo limitations

- **The app must be open when a task starts.** Starting a task while the app is closed or completely backgrounded at `T_start` is not implemented. Keep the app open for the demo; if the process is not running at `T_start`, the task is marked as missed on the next launch.
- If the initial alarm is stopped, the leave alarm depends on the location monitoring task staying alive until the user moves beyond 100 m. If the app is force-stopped or the operating system blocks background work, the leave alarm may not start until the app is reopened.
- If the user never leaves the 100 m area, the task remains in `monitoring` until **End task** is used. The one-active-task limit prevents starting another task until then.
- Flight lookup and route ETA are manual. No flight-data or route API is connected, and no API keys are required.
- Only one active task is allowed at a time.
- **Alarms & reminders** is required for the native ringing service. **Full-screen alerts** is optional but recommended; without it the alarm still rings as a heads-up notification and may not take over a locked screen.
- Android uses a foreground location service and shows a persistent notification while monitoring. The manifest declares background location permission for future work, but the demo only requests foreground location permission on Android.
- Aggressive OEM battery management can still delay or stop background work. Real-device validation is required.
- This is an Android demo. The shared code targets iOS as well, but no iOS build or real-device validation has been done.
- The current revision has not been validated on a physical Android device. Test on a real device before relying on it.

## Android build and run

### Prerequisites

- Node.js 20 or later (LTS recommended).
- JDK 17 or later (tested with JDK 21).
- Android SDK with:
  - Platform 37 (`platforms;android-37.0` in the current SDK generation)
  - Build-Tools 37.0.0
  - NDK 27.1.12297006
  - CMake 3.30.5
  - Platform-Tools
- A physical Android device with USB debugging, or an emulator. A development build is required; Expo Go is not sufficient for alarms or background location.

### Install and check

```bash
npm install
npm run typecheck
npm test
npm run export:android
```

`npm run export:android` creates a production-style JavaScript bundle for Android without performing a native build.

### Development build on a device

```bash
npm run prebuild
npm run android:build
```

`npm run prebuild` generates the native `android/` project. It is ignored by Git and can be regenerated at any time. `npm run android:build` builds and installs a debug app and starts Metro.

### Standalone demo APK

```bash
npm run prebuild
cd android
./gradlew assembleRelease
```

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`. The generated project signs release builds with the default debug keystore; that is suitable for a local demo but not for production distribution. The release build embeds the JavaScript bundle.

### Environment variables

The demo needs no API keys or environment variables. Future API integrations must keep private keys out of the client bundle and out of Git. Variables with the `EXPO_PUBLIC_` prefix can be embedded in the client build and must not contain secrets.

## Project structure

```text
src/
├── app/                 Expo Router screens
│   ├── _layout.tsx      Navigation, bootstrap, foreground checks
│   ├── index.tsx        Home and active task
│   ├── flight/create.tsx
│   ├── task/[id].tsx    Task details and alarm controls
│   └── history.tsx
├── components/          Shared UI components
├── constants/           Theme constants
├── db/                  SQLite schema, migrations, and repository
├── domain/              Pure types and business logic
├── hooks/               Clock and alarm-action hooks
├── services/            Alarm scheduling, location, permissions, task lifecycle
├── store/               Zustand task store
└── utils/               Formatting helpers
```

The business rules live in `src/domain/`, separate from UI and platform APIs. The task controller serializes state changes so alarm stop/acknowledgement, the leave-alarm transition, and recovery cannot race each other.

## Testing

```bash
npm test
npm run typecheck
```

The unit tests cover:

- airport-local time to UTC conversion, cross-midnight flights, time zones, and daylight-saving gaps;
- `T_start` calculation;
- distance calculation, the strict 100 m threshold, accuracy filtering, and the three-consecutive-reading rule;
- task-input normalization and validation;
- state-machine transitions;
- initial/leave alarm id resolution and stop-outcome rules.

The native alarm ring screen, two-stage lifecycle, full-screen takeover, Android alarm permissions, and explicit End task must be validated on a physical device.

## Technology stack

| Area | Implementation |
|---|---|
| Language | TypeScript |
| Mobile framework | React Native with Expo SDK 58 |
| Navigation | Expo Router |
| State management | Zustand |
| Local persistence | Expo SQLite |
| Location | Expo Location and Expo Task Manager |
| Alarm | react-native-alarm-scheduler (AlarmManager, foreground ringing service, full-screen alarm UI) |
| Time-zone handling | Luxon |
| Testing | Jest with jest-expo |
| Route ETA | Planned Google Routes API integration |
| Flight data | Planned flight data API integration (provider to be selected) |
| CI and builds | GitHub Actions and EAS Build are planned |

## Privacy and security

- Location data is used only for route calculation and the active task.
- The demo stores task data locally in SQLite and does not upload location history.
- Only the location and task data required for the feature should be stored.
- API secrets must not be committed to the repository.
- Environment variables with the `EXPO_PUBLIC_` prefix may be included in the client build and must not contain secret keys.
- Logs must not contain unnecessary precise location data.

## Roadmap

- [x] Product requirements drafted
- [x] Initialize the Expo and TypeScript project
- [x] Implement flight time calculation with manual inputs and a manual travel-time estimate
- [x] Implement the two-stage native alarm lifecycle (initial acknowledgement, vibration-only leave alarm, explicit end)
- [x] Implement background location monitoring and the leave-alarm trigger for Android
- [ ] Start a scheduled task and alarm while the app is closed
- [ ] Integrate a flight data API
- [ ] Integrate a route ETA API
- [ ] Validate alarm permissions, full-screen takeover, and background behavior on real Android and iOS devices
- [ ] Build and validate an iOS demo
- [ ] Prepare documentation and publish the first GitHub release

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to discuss the proposed change.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
