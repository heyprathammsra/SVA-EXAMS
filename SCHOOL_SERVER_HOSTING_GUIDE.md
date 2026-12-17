# School Server Hosting Guide (Simple Non-IT Setup)

This application runs directly on your school computer or local server using an automatic, built-in **SQLite (WAL Mode)** database. You do **not** need to install MySQL, PostgreSQL, or any external database server.

---

## Step 1: Install Node.js (One-Time Setup)
1. Download and install **Node.js 22 (LTS)** from [https://nodejs.org](https://nodejs.org).
2. Click Next -> Next -> Finish with the default options.

---

## Step 2: Configure Your School Passwords
1. Inside the project folder, copy `.env.example` and rename the copy to `.env`.
2. Open `.env` in Notepad and set your chosen passwords:
   ```env
   ADMIN_PASSWORD="YourStrongAdminPassword"
   TEACHER_PRATHAM_PASSWORD="YourTeacherPassword"
   AUTH_SESSION_SECRET="AnyLongRandomSecretPhraseForYourSchool2026"
   DB_PROVIDER="sqlite"
   SQLITE_DB_PATH=".data/school-erp.sqlite"
   ```

---

## Step 3: Start the School Server (3 Simple Commands)
Open Command Prompt (Windows) or Terminal (Mac/Linux) inside the project folder and run:

```bash
npm install
npm run build
npm start
```

The server is now live!
- On the server computer: open **http://localhost:3000**
- On teachers' laptops/phones on the same school Wi-Fi: open **http://YOUR-SERVER-IP:3000** (for example, `http://192.168.1.50:3000`).

---

## How to Back Up & Verify Your Entire School Database
All student records, exam marks, remarks, custom report card templates, and uploaded logos/photos live inside one single folder:

- **`.data/school-erp.sqlite`** — Your complete school database (SQLite WAL mode).
- **`.data/assets/`** — All uploaded school logos, stamps, signatures, and student passport photos.
- **`.data/backups/`** — Automatic pre-restore safety checkpoints created inside Admin Settings.

**1-Click In-App Backup:** Go to **Settings → School Server Database → Download Full Archive (.zip)** to download all marks, students, templates, teacher accounts, and student photos in one portable file.
**1-Click School Wi-Fi Link:** In **Settings → School Server Database → School Wi-Fi Teacher Access Link**, copy your local address and share it with teachers on the same Wi-Fi network.
**To back up manually:** Copy the **`.data`** folder to a USB drive or Google Drive, and paste it into a new server computer before running `npm start`.
