# DontForgetUrStuff

DontForgetUrStuff is a cross-platform mobile reminder app for iOS and Android that helps air travelers remember their essential items before leaving for the airport. It schedules a reminder from the flight's departure time and the estimated travel time to the airport, then monitors the user's location while reminders are active.

> **Project status:** Initial Android demo. The core reminder flow works with manual flight entry and a manual travel-time estimate. Flight lookup, route ETA, and starting a task while the app is closed are not implemented yet.

## Demo walkthrough

1. Start the app and tap **Create reminder**.
2. Tap **Load example flight**. This fills a sample flight and sets the departure time so the reminder starts in about one minute.
3. Tap **Create reminder** and grant notification and location permissions.
4. Stay on the reminder screen. Keep the app open; the app keeps the screen awake during the start window.
5. At the start time, the app records the current location, starts a foreground location service, and sends the first check-in reminder. More reminders follow every 30 minutes.
6. Tap **Demo: simulate leaving the area** to send three synthetic accurate locations about 111 m from the start. This exercises the same three-reading movement rule as real GPS updates.
7. Alternatively, tap **Dismiss reminder**. The task ends and all future reminders stop.
8. Open **History** to see every task and its outcome.

If the sample timing expires before you create the task, tap **Set start in ~1 min** again.

## What the demo implements

- Manual flight number, date, departure airport, local departure time, airport time zone, and travel-time estimate.
- Airport-local departure time converted to UTC with IANA time-zone handling, including daylight-saving gaps.
- `T_start = T_departure - 3 hours - dT_onroute`.
- Reminder state machine persisted in SQLite.
- Local reminders through `expo-notifications`:
  - first reminder immediately when monitoring begins;
  - subsequent reminders every 30 minutes;
  - Android channel with sound and vibration;
  - a **Dismiss** action on notifications.
- Location monitoring through `expo-location` and `expo-task-manager`:
  - baseline `P_org` recorded when monitoring begins;
  - background updates through an Android foreground service;
  - only fixes with accuracy ≤ 50 m count;
  - three consecutive valid fixes more than 100 m from the baseline trigger one silent vibration and end the task.
- Manual dismissal during monitoring and cancellation before the task starts.
- Recovery of monitoring tasks after an app restart where the operating system allows it. A scheduled task whose start time passed while the app was not running is marked as missed on the next launch.
- History of all tasks and end reasons, stored locally.
- Demo helpers: sample flight, near-term start timing, and simulated movement.

## Known demo limitations

- **The app must be open when a task starts.** Starting a task while the app is closed or completely backgrounded at `T_start` is not implemented. Keep the app open for the demo; if the process is not running at `T_start`, the task is marked as missed on the next launch.
- Flight lookup and route ETA are manual. No flight-data or route API is connected, and no API keys are required.
- Only one active reminder is allowed at a time.
- Reminder notifications are pre-scheduled for 24 hours after monitoring starts. A real implementation needs a rolling scheduler for longer monitoring.
- Android uses a foreground location service and shows a persistent notification while monitoring. The manifest declares background location permission for future work, but the demo only requests foreground location permission on Android.
- Android exact-alarm permission is not requested. OEM battery management and Doze may delay notifications.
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
- A physical Android device with USB debugging, or an emulator. A development build is required; Expo Go is not sufficient for background location.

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
│   ├── task/[id].tsx    Task details and monitoring controls
│   └── history.tsx
├── components/          Shared UI components
├── constants/           Theme constants
├── db/                  SQLite schema and repository
├── domain/              Pure types and business logic
├── hooks/               Clock and notification-response hooks
├── services/            Notifications, location, permissions, task lifecycle
├── store/               Zustand task store
└── utils/               Formatting helpers
```

The business rules live in `src/domain/`, separate from UI and platform APIs. The task controller serializes state changes so terminal events such as manual dismissal and movement detection cannot both win.

## Testing

```bash
npm test
npm run typecheck
```

The unit tests cover:

- airport-local time to UTC conversion, cross-midnight flights, time zones, and daylight-saving gaps;
- `T_start` calculation and reminder-slot generation;
- distance calculation, the strict 100 m threshold, accuracy filtering, and the three-consecutive-reading rule;
- task-input normalization and validation;
- allowed state-machine transitions.

The current demo revision has been type-checked, unit-tested, checked with Expo Doctor (20/20 checks), bundled for Android, and compiled locally into a release APK with the generated debug signing key. Real-device testing of notifications, background location, permission changes, Doze, and process termination is still required.

## Technology stack

| Area | Implementation |
|---|---|
| Language | TypeScript |
| Mobile framework | React Native with Expo SDK 58 |
| Navigation | Expo Router |
| State management | Zustand |
| Local persistence | Expo SQLite |
| Location | Expo Location and Expo Task Manager |
| Notifications | Expo Notifications |
| Time-zone handling | Luxon |
| Testing | Jest with jest-expo |
| Route ETA | Planned Google Routes API integration |
| Flight data | Planned flight data API integration (provider to be selected) |
| CI and builds | GitHub Actions and EAS Build are planned |

## Privacy and security

- Location data is used only for route calculation and the active reminder task.
- The demo stores task data locally in SQLite and does not upload location history.
- Only the location and task data required for the feature should be stored.
- API secrets must not be committed to the repository.
- Environment variables with the `EXPO_PUBLIC_` prefix may be included in the client build and must not contain secret keys.
- Logs must not contain unnecessary precise location data.

## Roadmap

- [x] Product requirements drafted
- [x] Initialize the Expo and TypeScript project
- [x] Implement flight time calculation with manual inputs and a manual travel-time estimate
- [x] Implement reminder scheduling, state persistence, and manual dismissal
- [x] Implement background location monitoring and movement-based termination for Android
- [ ] Start a scheduled task while the app is closed (native alarm or background start)
- [ ] Integrate a flight data API
- [ ] Integrate a route ETA API
- [ ] Validate notifications and background behavior on real Android and iOS devices
- [ ] Build and validate an iOS demo
- [ ] Prepare documentation and publish the first GitHub release

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to discuss the proposed change.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
