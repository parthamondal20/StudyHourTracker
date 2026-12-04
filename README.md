# 📚 StudyFlow – Study Hour Tracker

**StudyFlow** is a mobile application designed to help students track their study hours, manage daily learning goals, and monitor their test preparation progress.

The goal is to make studying more organized by providing subject-wise time tracking, study sessions, test sessions, and progress summaries — all from one place.

## ✨ Features

- **Dashboard:** Get an overview of your daily study progress and learning activity.
- **Subject Management:** Add and manage individual subjects.
- **Study Timer:** Track the time spent learning and studying each subject.
- **Test Timer:** Separately track time spent solving questions, practicing, and taking mock tests.
- **Daily Goals:** Set daily study targets and monitor your progress.
- **Study Streaks:** Keep track of consistent study habits.
- **Study Calendar:** View your study activity over time.
- **Offline First:** Designed to work without an internet connection or backend server.

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| React Native | Mobile application development |
| Expo | Development and build tooling |
| TypeScript | Type safety |
| Expo Router | File-based navigation |
| NativeWind | Styling with Tailwind CSS |
| SQLite | Local database and persistent storage |
| Ionicons | Application icons |

## 📱 Application Screens

1. **Home Dashboard** – Daily statistics and subject overview.
2. **Daily Targets** – Manage study goals.
3. **Focus & Test Timer** – Track study and practice sessions.
4. **Study Calendar** – Review study activity.
5. **Subject Details** – View individual subject progress.

## 🚀 Getting Started

### Prerequisites

- Node.js
- npm
- Expo Go or an Android development environment

### Installation

Clone the repository:

```bash
git clone <https://github.com/parthamondal20/StudyHourTracker.git>
```

Navigate to the project directory:

```bash
cd StudyHourTracker
```

Install dependencies:

```bash
npm install
```

Start the Expo development server:

```bash
npx expo start
```

You can then open the application using Expo Go or an Android emulator.

## 📂 Project Structure

```text
StudyHourTracker/
│
├── src/
│   ├── app/
│   │   ├── (tabs)/
│   │   │   ├── index.tsx
│   │   │   ├── targets.tsx
│   │   │   ├── focus.tsx
│   │   │   └── calendar.tsx
│   │   │
│   │   ├── subject/
│   │   ├── session/
│   │   └── _layout.tsx
│   │
│   ├── components/
│   ├── database/
│   ├── hooks/
│   ├── services/
│   ├── types/
│   └── utils/
│
├── assets/
├── app.json
├── package.json
└── README.md
```

*The structure may evolve as development progresses.*

## 🗄️ Database & Architecture

StudyFlow follows a **local-first architecture**.

- SQLite is used for on-device data storage.
- No backend server is required.
- No internet connection is required for core functionality.
- Study sessions and subject information will be stored locally.
- Study and test durations are tracked separately.

## 🗺️ Development Roadmap

- [x] Initial Expo and React Native setup
- [x] Dashboard UI
- [x] Subject listing screen
- [x] Subject details navigation
- [x] Basic study timer
- [ ] SQLite database integration
- [ ] Persistent subject management
- [ ] Persistent study and test sessions
- [ ] Daily target management
- [ ] Automatic progress calculations
- [ ] Study streak calculation
- [ ] Study calendar
- [ ] Dashboard statistics from real data
- [ ] UI improvements and testing

## 🎯 Project Goal

The main objective of StudyFlow is to help students understand how they spend their study time, maintain consistency, and prepare more effectively for exams.

**Study smarter. Stay consistent. Track your progress.**

---

⭐ If you find this project interesting, feel free to explore and contribute.