# DontForgetUrStuff

DontForgetUrStuff is a cross-platform mobile reminder app for iOS and Android that helps air travelers remember their essential items before leaving for the airport. It schedules a reminder from the flight's departure time and the estimated travel time to the airport, then monitors the user's location while reminders are active.

> **Project status:** Early development. The product requirements are drafted, but the application source code has not been published yet. The details below describe the planned first release.

## How it works

1. The user enters a flight number and date, or manually enters the departure airport, scheduled departure time, and time zone. Manual entry is supported and takes priority.
2. The app obtains the flight's departure airport and scheduled departure time. The departure time is interpreted in the departure airport's local time zone and stored in UTC.
3. Using the user's current location, the app requests the estimated travel time (`dT_onroute`) to the departure airport.
4. The reminder start time is calculated as:

   ```text
   T_start = T_departure - 3 hours - dT_onroute
   ```

5. At `T_start`, the app records the current location as the baseline `P_org`, enters the `monitoring` state, and starts periodic reminders and location monitoring together.
6. The first reminder runs immediately when monitoring starts; subsequent reminders run every 30 minutes.
7. The task ends when the user explicitly dismisses the reminder, or when three consecutive valid location readings (accuracy ≤ 50 m) show that the user is more than 100 m from `P_org`.
   - Manual dismissal stops all reminders and location monitoring.
   - Movement-based termination triggers one silent vibration, with no ringtone, then stops all reminders and location monitoring.

If the location is unavailable at `T_start`, the app waits 5 minutes and retries up to 3 times. If no valid location is obtained, the task fails. If `T_start` has already passed when a task is created or restored, the task is marked as `missed` and is not started.

## Planned features

- Flight lookup by flight number and date, with manual entry available and preferred.
- Time-zone-aware scheduling for domestic, international, cross-midnight, and daylight-saving cases.
- Route distance and ETA lookup for travel to the departure airport.
- Local reminders with vibration and ringtone every 30 minutes.
- Background location monitoring with accuracy filtering and consecutive-sample confirmation.
- Persistent task state, end reasons, and recovery after app restarts where the operating system allows it.
- Task history.
- Clear privacy and permission messaging.

## Platforms

- iOS
- Android

The current scope does not include a desktop or web client.

Background location and notification behavior depend on operating-system permissions and restrictions. Expo Go is not sufficient to validate all native capabilities; development builds are required. Reminder reliability after the user force-quits the app, revokes permissions, powers off the device, or restricts background execution must be validated on real iOS and Android devices.

## Planned technology stack

| Area | Technology |
|---|---|
| Language | TypeScript |
| Mobile framework | React Native with Expo |
| Navigation | Expo Router |
| State management | Zustand |
| Data fetching | TanStack Query |
| Local persistence | Expo SQLite |
| Location | Expo Location and Expo Task Manager, with native modules if needed |
| Notifications | Expo Notifications |
| Route ETA | Google Routes API |
| Flight data | Flight data API provider to be selected |
| Testing | Jest and Maestro |
| CI and builds | GitHub Actions; EAS Build for iOS cloud builds |

## Privacy and security

- Location data is used only for route calculation and the active reminder task.
- Location history is not uploaded continuously to a server by default.
- Only the location and task data required for the product's functionality should be stored.
- API secrets must not be committed to the repository.
- Environment variables with the `EXPO_PUBLIC_` prefix may be included in the client build and must not contain secret keys.
- Logs must not contain unnecessary precise location data.

## Development setup

Application code has not been added yet. Development and build instructions will be documented here once the initial Expo and TypeScript project is scaffolded, including environment variable setup, development builds, and device testing.

## Roadmap

- [x] Product requirements drafted
- [ ] Initialize the Expo and TypeScript project
- [ ] Implement flight time and route calculations
- [ ] Implement reminder scheduling, state persistence, and manual dismissal
- [ ] Implement background location monitoring and movement-based termination
- [ ] Integrate a flight data API
- [ ] Validate notifications and background behavior on real iOS and Android devices
- [ ] Prepare documentation and publish the first GitHub release

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to discuss the proposed change.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
