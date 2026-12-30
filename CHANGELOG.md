# Changelog

Times are Pakistan time (UTC+5). "First edit" is when work on the version began being written, and "finished" is when it was handed over for testing.

Versions were first called 0.1 to 0.14. From version 14 on they are plain whole numbers, the same as Android's build number, because 0.14 looks smaller than 0.2. Apps built from the older tags still show their old name.

## Version 16: Savings goals

30 Dec 2026. First edit 17:05, finished 17:09. 192 automated tests.

- Savings goals, such as a vacation, college fund or Hajj, tracked across several bank accounts, wallets and cash
- One progress bar per goal with a colour for each account, and the option to give a whole account to one goal
- Works out how much to save each month, and offers to save when the salary arrives
- Warns when an account holds less than what was set aside in it

## Version 15: Bills, committees and app lock

28 Dec 2026. First edit 17:30, finished 17:41. 180 automated tests.

- Bills and committees (kameti), with reminders before they are due
- Committee turns, who has paid, and drawing lots; a page on what Islamic scholars say about committees, with sources
- App lock with a PIN or fingerprint
- Buttons on the home screen for writing down cash
- Simple view: bigger text and pictures, and totals read aloud
- Ready-written udhaar reminders to send by WhatsApp or SMS
- One payment can be split between categories
- "Read wrong?" makes a report of a misread message with names and numbers hidden
- Monthly backup reminder
- Two new permissions: opening the lock by fingerprint, and setting reminders again after the phone restarts

## Version 14: Additional categories

28 Dec 2026. First edit 15:46, finished 15:47. Formerly 0.14. 161 automated tests.

- Added a category for smoking and paan, so these purchases can be marked and counted towards a goal
- Finds paan, tobacco and vape shops by name
- Fixed an update being able to undo a payment marked as zakat by hand

## Version 13: Calendar, zakat and sadaqah

27 Dec 2026. First edit 20:22, finished 20:24. Formerly 0.13. 154 automated tests.

- Spending calendar that colours each day by how much was spent
- Zakat calculator with nisab, payments made and the next due date
- Sadaqah record with an optional monthly intention

## Version 12: Restaurants and places

27 Dec 2026. First edit 20:11, finished 20:14. Formerly 0.12. 144 automated tests.

- Grew the list to 10,689 names, with restaurants, shops and places to go from OpenStreetMap
- New category: Outings and fun
- "Money in" and "Money out" became "Incoming" and "Outgoing"

## Version 11: Shops and services list

27 Dec 2026. First edit 20:03, finished 20:05. Formerly 0.11. 140 automated tests.

- Recognises 747 Pakistani shops, services and billers by name
- Correcting one branch corrects every branch of that shop
- Stopped people's names being mistaken for shops

## Version 10: Natural Urdu

27 Dec 2026. First edit 19:48, finished 19:49. Formerly 0.10. 132 automated tests.

- Rewrote the Urdu in everyday, idiomatic phrases instead of direct translation, after feedback from a native speaker

## Version 9: Warnings after spending

27 Dec 2026. First edit 16:50, finished 16:51. Formerly 0.9. 131 automated tests.

- A phone notification right after a payment that counts towards a goal, showing how much is left

## Version 8: Spend-less goals

26 Dec 2026. First edit 19:38, finished 19:41. Formerly 0.8. 120 automated tests.

- Pick a habit to cut down on and set a monthly limit
- A ring fills as you spend and turns red past the limit; a money box empties, cracks and breaks
- Shows which shops take the most
- "Thinking of buying?" pause before a purchase

## Version 7: Correct totals

26 Dec 2026. First edit 19:30, finished 19:30. Formerly 0.7. 111 automated tests.

- Fixed money received being counted as spent in some statements
- Shows every payment behind a month's total, so it can be checked and corrected

## Version 6: Bank statements (PDF)

26 Dec 2026. First edit 17:27, finished 17:33. Formerly 0.6. 106 automated tests.

- Reads PDF statements, including password-protected ones, with a PDF reader written for this app

## Version 5: Bank statements (CSV)

26 Dec 2026. First edit 15:57, finished 15:58. Formerly 0.5. 98 automated tests.

- Adds past payments from a CSV bank statement
- Finds the date and amount columns by itself, skips payments already recorded, and checks that the balances add up

## Version 4: Which bank or wallet

26 Dec 2026. First edit 15:45, finished 15:47. Formerly 0.4. 84 automated tests.

- Shows which bank or wallet each payment came from or went to
- Lists every account with its balance
- Recognises transfers between your own accounts
- Checks that the connection to bank apps is still working

## Version 3: Help when Android blocks SMS

26 Dec 2026. First edit 15:34, finished 15:35. Formerly 0.3. 74 automated tests.

- Step-by-step help for allowing SMS access when Android refuses it to an app installed outside the Play Store

## Version 2: Bank app notifications

26 Dec 2026. First edit 15:27, finished 15:28. Formerly 0.2. 74 automated tests.

- Reads payment notifications from Pakistani bank and wallet apps such as NayaPay, SadaPay and Alfa
- Skips chat apps and email, and asks before counting payments from an app it does not know

## Version 1: Automatic ledger

26 Dec 2026. First edit 14:27, finished 15:21. Formerly 0.1. 39 automated tests.

- Reads bank, JazzCash and Easypaisa payment SMS on the phone and writes them down by itself
- Sorts each payment into a category, and asks when it is not sure
- Flags messages that look like payment scams
- Keeps udhaar: who owes you and whom you owe
- English and Urdu, with a dark theme
- Month story: a look back at the month in the style of Spotify Wrapped
- Spending plan worked out from income, rent, bills and family size
