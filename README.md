# Hisaab (حساب)

A money ledger for Android that fills itself in. It is made for people in Pakistan who find it hard to keep track of their money.

Hisaab reads payment SMS and bank app notifications on the phone, sorts each payment, and shows where the money went. It uses fixed rules, not AI. The app has no internet permission, so nothing leaves the phone.

<p>
<img src="docs/screenshots/v13.png" width="230" alt="Calendar with each day coloured by how much was spent">
<img src="docs/screenshots/v8.png" width="230" alt="Junk food goal with a filling ring and a money box">
<img src="docs/screenshots/v16.png" width="230" alt="A college fund held in four accounts">
<img src="docs/screenshots/v10.png" width="230" alt="Home screen in Urdu">
</p>

## What it does

- Writes down payments from SMS, bank app notifications, and CSV or PDF bank statements
- Knows more than 10,000 Pakistani shops, restaurants and places by name
- Works out a spending plan from income, rent, bills and family size
- Sets limits on habits such as junk food or smoking, and warns right after a payment
- Colours a calendar by daily spending, and tells the story of each month
- Tracks savings goals across several accounts
- Reminds you before bills and committee (kameti) payments are due
- Keeps udhaar, zakat and sadaqah
- Can be locked with a PIN or fingerprint
- Has a simple view with bigger text that reads totals aloud
- Works in Urdu and English

## Download and install

**[Download the latest version](https://github.com/saadawan045/hisaab/releases/download/v16/hisaab-v16.apk)** or pick an older one from the table below.

1. Open the `.apk` file on a phone with Android 7 or newer.
2. Android will ask you to allow installing apps from your browser or file manager, and may warn that it does not know the app. That is normal for an app from outside the Play Store.
3. Open Hisaab. If Android blocks SMS access, the app shows how to allow it. You can also skip that and write payments by hand.

To see the progression, install the versions from oldest to newest; each one updates the last. To go back to an older version you must uninstall the newer one first. **Uninstalling deletes everything recorded**, unless you save a backup file in Settings.

These are test builds. Versions 1 to 13 show their old names (0.1 to 0.13) in Android's app info.

## How it grew

Each version has its own commit and tag, so you can open the code exactly as it was. The [changelog](CHANGELOG.md) has the full list of changes and the times.

| Version | Date | What changed | Tests | App | Screen |
|---|---|---|---|---|---|
| [1](../../tree/v1) | 26 Dec 2026 | **Automatic ledger.** Reads bank, JazzCash and Easypaisa payment SMS on the phone and writes them down by itself | 39 | [Download](https://github.com/saadawan045/hisaab/releases/download/v1/hisaab-v1.apk) | <img src="docs/screenshots/v1.png" width="140" alt="Version 1: Automatic ledger"> |
| [2](../../tree/v2) | 26 Dec 2026 | **Bank app notifications.** Reads payment notifications from Pakistani bank and wallet apps such as NayaPay, SadaPay and Alfa | 74 | [Download](https://github.com/saadawan045/hisaab/releases/download/v2/hisaab-v2.apk) | <img src="docs/screenshots/v2.png" width="140" alt="Version 2: Bank app notifications"> |
| [3](../../tree/v3) | 26 Dec 2026 | **Help when Android blocks SMS.** Step-by-step help for allowing SMS access when Android refuses it to an app installed outside the Play Store | 74 | [Download](https://github.com/saadawan045/hisaab/releases/download/v3/hisaab-v3.apk) | <img src="docs/screenshots/v3.png" width="140" alt="Version 3: Help when Android blocks SMS"> |
| [4](../../tree/v4) | 26 Dec 2026 | **Which bank or wallet.** Shows which bank or wallet each payment came from or went to | 84 | [Download](https://github.com/saadawan045/hisaab/releases/download/v4/hisaab-v4.apk) | <img src="docs/screenshots/v4.png" width="140" alt="Version 4: Which bank or wallet"> |
| [5](../../tree/v5) | 26 Dec 2026 | **Bank statements (CSV).** Adds past payments from a CSV bank statement | 98 | [Download](https://github.com/saadawan045/hisaab/releases/download/v5/hisaab-v5.apk) | <img src="docs/screenshots/v5.png" width="140" alt="Version 5: Bank statements (CSV)"> |
| [6](../../tree/v6) | 26 Dec 2026 | **Bank statements (PDF).** Reads PDF statements, including password-protected ones, with a PDF reader written for this app | 106 | [Download](https://github.com/saadawan045/hisaab/releases/download/v6/hisaab-v6.apk) | <img src="docs/screenshots/v6.png" width="140" alt="Version 6: Bank statements (PDF)"> |
| [7](../../tree/v7) | 26 Dec 2026 | **Correct totals.** Fixed money received being counted as spent in some statements | 111 | [Download](https://github.com/saadawan045/hisaab/releases/download/v7/hisaab-v7.apk) | <img src="docs/screenshots/v7.png" width="140" alt="Version 7: Correct totals"> |
| [8](../../tree/v8) | 26 Dec 2026 | **Spend-less goals.** Pick a habit to cut down on and set a monthly limit | 120 | [Download](https://github.com/saadawan045/hisaab/releases/download/v8/hisaab-v8.apk) | <img src="docs/screenshots/v8.png" width="140" alt="Version 8: Spend-less goals"> |
| [9](../../tree/v9) | 27 Dec 2026 | **Warnings after spending.** A phone notification right after a payment that counts towards a goal, showing how much is left | 131 | [Download](https://github.com/saadawan045/hisaab/releases/download/v9/hisaab-v9.apk) | <img src="docs/screenshots/v9.png" width="140" alt="Version 9: Warnings after spending"> |
| [10](../../tree/v10) | 27 Dec 2026 | **Natural Urdu.** Rewrote the Urdu in everyday, idiomatic phrases instead of direct translation, after feedback from a native speaker | 132 | [Download](https://github.com/saadawan045/hisaab/releases/download/v10/hisaab-v10.apk) | <img src="docs/screenshots/v10.png" width="140" alt="Version 10: Natural Urdu"> |
| [11](../../tree/v11) | 27 Dec 2026 | **Shops and services list.** Recognises 747 Pakistani shops, services and billers by name | 140 | [Download](https://github.com/saadawan045/hisaab/releases/download/v11/hisaab-v11.apk) | <img src="docs/screenshots/v11.png" width="140" alt="Version 11: Shops and services list"> |
| [12](../../tree/v12) | 27 Dec 2026 | **Restaurants and places.** Grew the list to 10,689 names, with restaurants, shops and places to go from OpenStreetMap | 144 | [Download](https://github.com/saadawan045/hisaab/releases/download/v12/hisaab-v12.apk) | <img src="docs/screenshots/v12.png" width="140" alt="Version 12: Restaurants and places"> |
| [13](../../tree/v13) | 27 Dec 2026 | **Calendar, zakat and sadaqah.** Spending calendar that colours each day by how much was spent | 154 | [Download](https://github.com/saadawan045/hisaab/releases/download/v13/hisaab-v13.apk) | <img src="docs/screenshots/v13.png" width="140" alt="Version 13: Calendar, zakat and sadaqah"> |
| [14](../../tree/v14) | 28 Dec 2026 | **Additional categories.** Added a category for smoking and paan, so these purchases can be marked and counted towards a goal | 161 | [Download](https://github.com/saadawan045/hisaab/releases/download/v14/hisaab-v14.apk) | <img src="docs/screenshots/v14.png" width="140" alt="Version 14: Additional categories"> |
| [15](../../tree/v15) | 28 Dec 2026 | **Bills, committees and app lock.** Bills and committees (kameti), with reminders before they are due | 180 | [Download](https://github.com/saadawan045/hisaab/releases/download/v15/hisaab-v15.apk) | <img src="docs/screenshots/v15.png" width="140" alt="Version 15: Bills, committees and app lock"> |
| [16](../../tree/v16) | 30 Dec 2026 | **Savings goals.** Savings goals, such as a vacation, college fund or Hajj, tracked across several bank accounts, wallets and cash | 192 | [Download](https://github.com/saadawan045/hisaab/releases/download/v16/hisaab-v16.apk) | <img src="docs/screenshots/v16.png" width="140" alt="Version 16: Savings goals"> |

The screenshots show made-up demo payments.

This repository was put together on 28 December 2026. The earlier versions were rebuilt from the recorded edits, and each one was built and passed its own tests. The commit dates are when each version was finished.

## How it is built

- The ledger, rules and screens are plain JavaScript in `app/assets`, with no libraries
- A small Java layer in `app/src` handles SMS, notifications and files, and includes a PDF text reader written for this app
- `test` holds 192 automated tests

Run the tests with Node.js (the PDF tests also need a JDK):

```
node --test "test/*.test.js"
```

Build the app on Windows with a JDK and the Android SDK packages `platforms;android-36` and `build-tools;36.1.0`. The result is signed with a test key.

```
powershell -ExecutionPolicy Bypass -File build.ps1
```

## Status

This is a test version, not a public release. The zakat screen is a calculator, not a religious ruling.

## Credits

- Map place names in `app/assets/places.js`: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database Licence
- Built with [Claude Code](https://claude.com/claude-code)
