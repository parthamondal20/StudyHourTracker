// Project root: index.ts   (and set  "main": "index.ts"  in package.json)
//
// Notification button taps and alarms can wake the app with NO UI, so the
// background handlers must be registered here, before the router loads.
import "./src/services/timerBackground";
import "expo-router/entry";