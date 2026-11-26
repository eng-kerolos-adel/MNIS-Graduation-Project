# الدليل الكامل لتشغيل وبناء ورفع مشروع MNIS (بنظام Flow متسلسل من البداية للنهاية)

هذا الدليل مرتّب كـ **مسار عمل متسلسل (End-to-End Command Flow)** يبدأ من جهاز جديد (Step 0)، مرورًا بتشغيل المنظومة محليًا على كل الأجهزة (الويب، محاكي أندرويد، موبايل أندرويد حقيقي USB أو Wi-Fi، وأدوات Firebase المحلية)، ثم فحوصات الجودة، فالبناء للإنتاج، فالرفع الكامل على السحابة والتحقق الحي، وأخيرًا المزامنة مع GitHub وحلول الطوارئ.

> **قواعد PowerShell الأساسية في المشروع (Windows):**
> 1. افصل الأوامر المتتابعة بـ `;` بدل `&&` (في PowerShell 5.1 علامة `&&` تعطي خطأ).
> 2. استخدم `npm.cmd` و `npx.cmd` لتفادي قيود `ExecutionPolicy` الخاصة بسكربتات `.ps1`.
> 3. لا تنشر أو تطبع محتوى ملفات `.env` أو المفاتيح السرية في الـ Terminal العام.
> 4. افتح كل خدمة محلية في **نافذة PowerShell مستقلة** لأن السيرفرات تبقى شغالة في الواجهة الأمامية (Foreground).

---

## الخريطة الشاملة للمسار (Master Flow)

```mermaid
flowchart TD
    F0["Flow 0: مرجع الروابط والمسارات والقواعد"] --> F1["Flow 1: تجهيز الجهاز والأدوات والاعتماديات (أول مرة)"]
    F1 --> DECIDE{"ما هو هدفك الآن؟"}
    DECIDE -- "تجربة وتطوير محلي" --> F2["Flow 2: التشغيل المحلي بالترتيب (API ثم Portal ثم App)"]
    F2 --> F3["Flow 3: بوابة فحص الجودة (Typecheck / Lint / Analyze / Test)"]
    DECIDE -- "بناء ورفع للسيرفر" --> F3
    F3 -- "كل الفحوصات سليمة" --> F4["Flow 4: البناء للإنتاج (API + Portal Static + Web + APK)"]
    F4 --> F5["Flow 5: الرفع السحابي الكامل والتحقق الحي (Firebase + Health Check)"]
    F5 --> F6["Flow 6: مزامنة الكود عبر Git و 4 مستودعات Subtree"]
    F2 -. "مشكلة بورت أو كاش أو كاميرا أو جرادل" .-> F7["Flow 7: مسارات الطوارئ وحل الأعطال الشائعة"]
    F4 -. "فشل بناء Gradle أو Next.js" .-> F7
```

---

## Flow 0: بطاقة المرجع السريع (الروابط والمنافذ والمسارات)

| المكون | الرابط المحلي (Local) | الرابط الحي على السيرفر (Production) | المسار داخل المشروع |
| :--- | :--- | :--- | :--- |
| **الـ API الخلفي (`mnis-api`)** | `http://localhost:3001` | `https://mnisapi-us3t3trtzq-ew.a.run.app` | `d:\My-Important-Projectes\MNIS\mnis-api` |
| **فحص صحة الـ API** | `http://localhost:3001/health` | `https://mnis-egypt-dev.web.app/health` | Cloud Function `mnisApi` (`europe-west1`) |
| **توثيق Swagger للـ API** | `http://localhost:3001/docs` | `https://mnis-egypt-dev.web.app/docs` | `mnis-api` (يُعاد توجيهه عبر Hosting) |
| **بوابة الكوادر والادمن (`mnis-portal`)** | `http://localhost:3000` | `https://mnis-egypt-dev.web.app` | `d:\My-Important-Projectes\MNIS\mnis-portal` |
| **تطبيق المواطن ويب (`citizen-web`)** | عبر `flutter run -d chrome` | `https://mnis-egypt-dev-citizen.web.app` | `d:\My-Important-Projectes\MNIS\mnis_app` |
| **تطبيق المواطن Android APK** | `app-debug.apk` أو `--release` | `MNIS-Citizen-PreFinal-v1.0.0.apk` | جذر المشروع (`com.kerolosadel.mnis_app`) |
| **لوحة قاعدة البيانات المحلية** | `http://localhost:5555` | Firebase / PostgreSQL Cloud | `mnis-api\prisma\schema.prisma` |
| **محاكي Firebase المحلي (UI)** | `http://127.0.0.1:4000` | `https://console.firebase.google.com/project/mnis-egypt-dev/overview` | `firebase.json` & `.firebaserc` |
| **قواعد وفهارس Firestore** | `127.0.0.1:8080` (Emulator) | قاعدة `(default)` في إقليم `eur3` | `firestore.rules`, `firestore.indexes.json` |
| **محاكي Auth و Hosting المحلي** | Auth `9099` / Hosting `5000` / AppHosting `5004` | Firebase Auth & Hosting | `firebase.json` |

---

## Flow 1: تجهيز الجهاز وتثبيت الاعتماديات (يُنفذ أول مرة أو بعد سحب تحديثات كبيرة)

امشِ على الخطوات **1.1 إلى 1.7 بالترتيب** قبل تشغيل أي شيء على جهاز جديد أو بعد تغيير الباكدجات:

### الخطوة 1.1: فحص الأدوات المثبتة على الويندوز
**الهدف:** التأكد من وجود Node.js و Flutter و Java (JDK 21+) و ADB و Git و Firebase CLI وأنها مضافة للـ `PATH`.
```powershell
cd d:\My-Important-Projectes\MNIS
node -v; npm.cmd -v; flutter --version; java -version; adb version; git --version; firebase --version
```
* **ماذا يفعل كل جزء؟**
  * `cd d:\My-Important-Projectes\MNIS`: يدخل على مجلد المشروع الرئيسي.
  * `node -v; npm.cmd -v`: يتحقق من نسخة Node.js (المشروع مبني لـ Node 22 في `firebase.json`) ومدير الحزم.
  * `flutter --version`: يتحقق من نسخة Flutter و Dart SDK.
  * `java -version`: يتحقق من وجود JDK (ضروري لبناء Android وتشغيل Firebase Emulators، والـ Gradle مضبوط في `mnis_app/android/gradle.properties` على `C:/Program Files/Android/Android Studio/jbr`).
  * `adb version`: يتحقق من أداة توصيل هواتف ومحاكي الأندرويد.
  * `git --version; firebase --version`: يتحقق من أداتي الرفع إلى GitHub و Firebase.
* **النتيجة المتوقعة:** طباعة أرقام الإصدارات لكل أداة بدون خطأ `not recognized`.

---

### الخطوة 1.2: فحص الجاهزية العميقة لبيئة Flutter
**الهدف:** التأكد من سلامة Android SDK و Chrome و Visual Studio / الأدوات اللازمة لتشغيل وبناء `mnis_app`.
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter doctor -v
```
* **ماذا يفعل الأمر؟** يفحص كل منصات Flutter (Android toolchain، Chrome، متصلو الأجهزة، Android licenses).
* **لو ظهرت رسالة تراخيص أندرويد ناقصة:**
  ```powershell
  flutter doctor --android-licenses
  ```
  ثم اضغط `y` للموافقة على كل التراخيص.

---

### الخطوة 1.3: تثبيت اعتماديات الـ API وتوليد عميل Prisma
**الهدف:** تحميل حزم NestJS و Prisma في `mnis-api` وتوليد `Prisma Client` تلقائيًا.
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-api; npm.cmd install
```
* **ماذا يفعل الأمر؟**
  * يثبت كل الحزم المذكورة في `mnis-api\package.json` داخل `node_modules`.
  * يشغّل سكربت `postinstall` تلقائيًا وهو `prisma generate` ليُنشئ ملفات التعامل مع قاعدة البيانات بناءً على `prisma\schema.prisma`.
* **أمر إضافي إذا عدّلت `prisma\schema.prisma` لاحقًا:**
  ```powershell
  cd d:\My-Important-Projectes\MNIS\mnis-api; npm.cmd run prisma:generate
  ```

---

### الخطوة 1.4: تهيئة قاعدة البيانات (عند إعداد قاعدة بيانات فارغة لأول مرة فقط)
**الهدف:** مزامنة الجداول مع PostgreSQL، وتشغيل تهيئة البيانات الأساسية.

> **تحذير مهم:** لا تشغّل `seed` أو أي أمر تهيئة يمسح بيانات على قاعدة بيانات إنتاج حية إلا لو متأكد من غرضه! على جهاز التطوير أو قاعدة بيانات جديدة اتبع الترتيب التالي:

```powershell
cd d:\My-Important-Projectes\MNIS\mnis-api
npx.cmd prisma db push
npm.cmd run db:init
```
* **ماذا تفعل هذه الأوامر؟**
  * `npx.cmd prisma db push`: يقرأ `prisma\schema.prisma` وينشئ أو يحدّث الجداول والأعمدة في قاعدة البيانات المربوطة في `mnis-api\.env`.
  * `npm.cmd run db:init`: يشغّل `node scripts/db-init.js` لتهيئة بيانات التشغيل الأساسية الآمنة.
* **أوامر قاعدة البيانات الاختيارية (حسب الحاجة):**
  * **تطبيق Migrations مسجلة (للتطوير/الإنتاج المنضبط):**
    ```powershell
    cd d:\My-Important-Projectes\MNIS\mnis-api; npx.cmd prisma migrate deploy
    ```
  * **تعبئة بيانات أولية تجريبية (`seed.js`) — للتطوير فقط:**
    ```powershell
    cd d:\My-Important-Projectes\MNIS\mnis-api; npm.cmd run seed
    ```
  * **فتح واجهة مرئية لتصفح وتعديل الجداول (`Prisma Studio` على `http://localhost:5555`):**
    ```powershell
    cd d:\My-Important-Projectes\MNIS\mnis-api; npx.cmd prisma studio
    ```

---

### الخطوة 1.5: تثبيت اعتماديات بوابة الكوادر والادمن (`mnis-portal`)
**الهدف:** تحميل حزم Next.js و React و Tailwind في `mnis-portal`.
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-portal; npm.cmd install
```
* **ماذا يفعل الأمر؟** ينشئ `node_modules` داخل `mnis-portal` ويجهّز البوابة للتشغيل والبناء.

---

### الخطوة 1.6: جلب اعتماديات تطبيق المواطن (`mnis_app`)
**الهدف:** تحميل حزم Dart و Flutter المذكورة في `mnis_app\pubspec.yaml`.
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter pub get
```
* **ماذا يفعل الأمر؟** يحدث `.dart_tool` وملفات ربط الحزم لمنصتي `android` و `web`.

---

### الخطوة 1.7: تسجيل الدخول في Firebase وتفعيل المشروع الصحيح
**الهدف:** ربط جهازك بحساب Google الخاص بالمشروع وضبط مشروع `mnis-egypt-dev` كمشروع نشط.
```powershell
cd d:\My-Important-Projectes\MNIS
firebase login
firebase use mnis-egypt-dev
firebase projects:list
```
* **ماذا تفعل هذه الأوامر؟**
  * `firebase login`: يفتح المتصفح لتسجيل الدخول بحساب Google المصرّح له.
  * `firebase use mnis-egypt-dev`: يختار المشروع الافتراضي المحدد في `.firebaserc` (والذي يربط Hosting `portal` بـ `mnis-egypt-dev` و `citizen-web` بـ `mnis-egypt-dev-citizen`).
  * `firebase projects:list`: يعرض قائمة المشاريع للتأكد أن `*` أو `(current)` بجانب `mnis-egypt-dev`.
* **أمر اختياري (معرفة بصمات SHA-1 و SHA-256 لأندرويد لإعدادات Firebase Auth / Google Sign-In):**
  ```powershell
  cd d:\My-Important-Projectes\MNIS\mnis_app\android; .\gradlew.bat signingReport
  ```

---

## Flow 2: التشغيل المحلي بالترتيب الصحيح (تجربة كل الأجهزة)

لتجربة المشروع كاملًا على جهازك بدون مشاكل ربط، التزم بالترتيب المرسوم هنا:

```mermaid
flowchart LR
    W0["نافذة 0 اختياري: Firebase Emulators"] --> W1["نافذة 1: تشغيل mnis-api على 3001"]
    W1 --> H1{"هل /health رد بـ status ok؟"}
    H1 -- "نعم" --> W2["نافذة 2: تشغيل mnis-portal على 3000"]
    W2 --> W3{"اختيار جهاز تشغيل mnis_app (نافذة 3)"}
    W3 --> D1["متصفح Chrome / Edge (localhost:3001)"]
    W3 --> D2["محاكي أندرويد Emulator (10.0.2.2:3001)"]
    W3 --> D3["موبايل USB حقيقي (adb reverse -> localhost:3001)"]
    W3 --> D4["موبايل Wi-Fi حقيقي (LAN IP:3001)"]
```

---

### الخطوة 2.0 (اختيارية): تشغيل محاكي Firebase المحلي في نافذة مستقلة (Window 0)
**متى تستخدمه؟** إذا كنت تريد اختبار Firestore أو Firebase Auth أو Hosting محليًا بدون المساس ببيانات السيرفر الحقيقي. (يتطلب JDK 21+ على `PATH`).
```powershell
cd d:\My-Important-Projectes\MNIS; firebase emulators:start
```
* **ماذا يفعل الأمر؟**
  * يشغّل المحاكيات المحددة في `firebase.json`:
    * `auth` على `127.0.0.1:9099`
    * `firestore` على `127.0.0.1:8080`
    * `hosting` على `127.0.0.1:5000`
    * `apphosting` على `127.0.0.1:5004`
    * لوحة التحكم `ui` على `http://127.0.0.1:4000`
* **أمر إضافي لحفظ البيانات عند الإيقاف واستعادتها في المرة القادمة:**
  ```powershell
  cd d:\My-Important-Projectes\MNIS; firebase emulators:start --import=./emulator-data --export-on-exit
  ```

---

### الخطوة 2.1 (إلزامية): تشغيل الـ API المحلي في نافذة مستقلة (Window 1)
**الهدف:** تشغيل سيرفر NestJS في وضع التطوير مع إعادة التشغيل التلقائي عند حفظ أي ملف.
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-api; npm.cmd run start:dev
```
* **ماذا يفعل الأمر؟** ينفذ `nest start --watch` ويرفع السيرفر على `http://localhost:3001`.
* **للتحقق فورًا (في نافذة أخرى) أن الـ API شغال:**
  ```powershell
  curl.exe -s http://localhost:3001/health
  ```
  * **النتيجة المتوقعة:** `{"status":"ok",...}` (ويمكنك فتح `http://localhost:3001/docs` في المتصفح لمشاهدة Swagger).
* **بديل سريع (تشغيل نسخة `dist/` المبنية محليًا بدون watch):**
  ```powershell
  cd d:\My-Important-Projectes\MNIS\mnis-api; npm.cmd run start:prod
  ```

---

### الخطوة 2.2: تشغيل بوابة الكوادر والادمن في نافذة مستقلة (Window 2)
**الهدف:** تشغيل `mnis-portal` على `http://localhost:3000` وربطها بالـ API المحلي (`http://localhost:3001`) عبر البروكسي الموجود في `next.config.mjs`.
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-portal; npm.cmd run dev
```
* **ماذا يفعل الأمر؟** ينفذ `next dev` ويشغّل البوابة على `http://localhost:3000` بحيث أي طلب إلى `/v1/*` يتحول تلقائيًا إلى `http://localhost:3001/v1/*`.
* **ملاحظة حاسمة لتجربة Webcam / الكاميرا في الاستقبال:**
  * افتح البوابة من المتصفح عبر `http://localhost:3000` (وليس via `http://192.168.x.x:3000`) لأن المتصفحات تسمح بـ `navigator.mediaDevices.getUserMedia` (تصوير المواطن بكاميرا الويب) فقط على `localhost` أو `https://`.
* **روابط مهمة للاختبار داخل البوابة:**
  * صفحة تسجيل مواطن جديد (مع التقاط الصورة بالكاميرا): `http://localhost:3000/reception/register`
  * صفحة مواطني الاستقبال: `http://localhost:3000/reception/citizens`
  * صفحة إدارة المنشآت والمستخدمين للأدمن: `http://localhost:3000/admin/users`

---

### الخطوة 2.3: تشغيل تطبيق المواطن (`mnis_app`) في نافذة مستقلة (Window 3) — اختر جهازك

#### الحالة أ: التشغيل على المتصفح (Chrome أو Edge)
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run -d chrome
```
أو على Edge:
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run -d edge
```
* **لماذا يعمل بدون flags؟** لأن `lib/core/config/env.dart` مضبوط في وضع Debug للويب على `http://localhost:3001` تلقائيًا.
* **للتشغيل على نفس بورت ثابت (مثلاً 8080) أو ضد Firebase Emulators:**
  ```powershell
  cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run -d chrome --web-port=8080 --dart-define=USE_FIREBASE_EMULATORS=true
  ```

#### الحالة ب: التشغيل على محاكي أندرويد (Android Emulator)
1. اعرض المحاكيات المتاحة وشغّل واحدًا منها (أو افتحه من Android Studio):
   ```powershell
   flutter emulators
   flutter emulators --launch <EMULATOR_ID>
   ```
2. تأكد أن المحاكي ظهر في قائمة الأجهزة:
   ```powershell
   flutter devices
   ```
3. شغّل التطبيق على المحاكي:
   ```powershell
   cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run
   ```
* **لماذا يعمل بدون flags؟** لأن `env.dart` مضبوط في وضع Debug على أندرويد على `http://10.0.2.2:3001` (وهو العنوان الذي يرى به محاكي أندرويد `localhost` الخاص بالكمبيوتر).
* **إذا أردت ربط المحاكي بـ Firebase Emulators المحلية أيضًا:**
  ```powershell
  cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run --dart-define=USE_FIREBASE_EMULATORS=true
  ```

#### الحالة ج: التشغيل على هاتف أندرويد حقيقي عبر كابل USB (الطريقة الأضمن)
1. فعّل **USB Debugging** على الهاتف ووصّله بالكابل، ثم تأكد من رؤيته:
   ```powershell
   adb devices -l
   ```
   *(يجب أن تظهر الحالة `device` وليس `unauthorized`)*.
2. نفّذ **عكس البورتات (`adb reverse`)** ليصل الهاتف إلى `localhost:3001` على الكمبيوتر عبر الكابل:
   ```powershell
   adb reverse tcp:3001 tcp:3001
   ```
   *(وإذا كنت تستخدم Firebase Emulators المحلية فاعكس بورتاتها أيضًا: `adb reverse tcp:8080 tcp:8080; adb reverse tcp:9099 tcp:9099`)*
3. شغّل التطبيق مع تمرير `localhost:3001` بدل `10.0.2.2`:
   ```powershell
   cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run -d <DEVICE_ID> --dart-define=API_BASE_URL=http://localhost:3001
   ```
* **ماذا يفعل `--dart-define=API_BASE_URL=http://localhost:3001`؟** يتجاوز القيمة الافتراضية `10.0.2.2:3001` (الخاصة بالمحاكي فقط) ويوجه الهاتف الفعلي إلى بورت `3001` المعكوس عبر USB.

#### الحالة د: التشغيل على هاتف أندرويد حقيقي عبر الواي فاي (Wi-Fi / بدون كابل)
1. اعرف IP الكمبيوتر على شبكة Wi-Fi (مثال `192.168.1.50`):
   ```powershell
   ipconfig | findstr /i "IPv4"
   ```
2. (اختياري) لو أردت أيضًا تشغيل `flutter run` لاسلكيًا عبر Wi-Fi بدون كابل:
   * عبر pairing في Android 11+: `adb pair <PHONE_IP>:<PAIR_PORT>` ثم `adb connect <PHONE_IP>:<DEBUG_PORT>`
   * أو تحويل USB إلى TCP/IP: `adb tcpip 5555; adb connect <PHONE_IP>:5555`
3. شغّل التطبيق مع تمرير IP الكمبيوتر في `API_BASE_URL`:
   ```powershell
   cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run -d <DEVICE_ID> --dart-define=API_BASE_URL=http://<PC_LAN_IP>:3001
   ```
* **تنبيه:** تأكد أن جدار الحماية (Windows Firewall) يسمح بالوصول لبورت `3001` على الشبكة الخاصة، وأن الهاتف والكمبيوتر على نفس شبكة الـ Wi-Fi.

#### الحالة هـ: التشغيل في وضع التطوير ضد السيرفر السحابي الحقيقي (Cloud API)
إذا أردت تجربة تعديلات واجهة التطبيق محليًا مع بيانات السيرفر السحابي الحقيقي بدل الـ API المحلي:
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run -d chrome --dart-define=API_BASE_URL=https://mnis-egypt-dev.web.app
```
*(ويمكنك استبدال `-d chrome` بـ `-d <DEVICE_ID>` على أي جهاز أندرويد).*

#### الحالة و: إضافة منصات جديدة مستقبلاً (Windows Desktop أو iOS)
المشروع `mnis_app` يحتوي حاليًا على مجلدي `android` و `web` فقط. إذا أردت لاحقًا تفعيل تشغيله كتطبيق Windows أو iOS (على Mac):
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter create --platforms=windows .
```
ثم:
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter run -d windows
```
*(ولـ iOS على جهاز macOS: `flutter create --platforms=ios .` ثم `pod install` داخل `ios/` و `flutter run -d ios`).*

---

## Flow 3: بوابة فحص الجودة قبل البناء (Quality Gate)

**نفّذ هذا المسار بعد أي تعديل وقبل البناء والرفع** للتأكد من عدم وجود أخطاء TypeScript أو Lint أو Dart Analyzer أو اختبارات مكسورة:

### الخطوة 3.1: فحص `mnis-api`
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-api; npm.cmd run typecheck; npm.cmd run build
```
* **ماذا يفعل؟** `tsc --noEmit -p tsconfig.json` يتحقق من سلامة الأنواع دون إخراج ملفات، ثم `nest build` يبني مجلد `dist/`.

### الخطوة 3.2: فحص `mnis-portal`
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-portal; npm.cmd run typecheck; npm.cmd run lint
```
* **ماذا يفعل؟** يفحص أنواع TypeScript عبر `tsc --noEmit` وقواعد ESLint / Next.js عبر `next lint`.

### الخطوة 3.3: فحص `mnis_app`
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter analyze; flutter test
```
* **ماذا يفعل؟** يشغّل المحلل الساكن لكل ملفات Dart في المشروع ثم يشغّل جميع اختبارات `test/`.

### الخطوة 3.4: تشغيل اختبار الـ E2E المخصص للـ API (اختياري — يتطلب تشغيل الـ API المحلي أولًا)
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-api; node e2e.js
```
* **ماذا يفعل؟** ينفذ سيناريوهات فحص End-to-End الموجودة في `mnis-api\e2e.js` ضد السيرفر.

---

## Flow 4: البناء الكامل للإنتاج (Production Build)

عندما ينجح **Flow 3**، نفّذ الخطوات التالية لبناء جميع ملفات الإنتاج محليًا قبل الرفع:

### الخطوة 4.1: بناء الـ API الخلفي (`mnis-api`)
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-api; npm.cmd run prisma:generate; npm.cmd run build
```
* **ماذا يفعل؟** يولّد `Prisma Client` ويبني كود NestJS الجاهز للنشر في `mnis-api\dist\` (ملاحظة: `firebase.json` يشغّل `npm --prefix mnis-api run build` أيضًا تلقائيًا كـ `predeploy`).
* **أمر اختياري (بناء صورة Docker للـ API من `mnis-api\Dockerfile` إذا احتجت تشغيله في حاوية):**
  ```powershell
  cd d:\My-Important-Projectes\MNIS\mnis-api; docker build -t mnis-api:latest .
  ```

---

### الخطوة 4.2: بناء البوابة كملفات ثابتة للرفع على Firebase Hosting (`mnis-portal`)
**خطوة حرجة:** يجب حذف مجلدات الكاش السابقة `.next` و `out` وضبط المتغير `$env:FIREBASE_STATIC_EXPORT="true"` لأن `next.config.mjs` يفعّل `output: "export"` فقط عند وجود هذا المتغير.

```powershell
cd d:\My-Important-Projectes\MNIS\mnis-portal
Remove-Item -Recurse -Force .next, out -ErrorAction SilentlyContinue
$env:FIREBASE_STATIC_EXPORT="true"
npm.cmd run build
Remove-Item Env:FIREBASE_STATIC_EXPORT -ErrorAction SilentlyContinue
```
* **ماذا يفعل؟**
  1. ينظف البناء القديم تمامًا حتى لا تبقى صفحات قديمة عالقة.
  2. يفعّل `FIREBASE_STATIC_EXPORT="true"` مؤقتًا في الجلسة ليخرج Next.js كل الصفحات إلى `mnis-portal\out` (وهو المجلد الذي يرفعه هدف `hosting:portal` في `firebase.json`).
  3. يحذف المتغير بعد البناء حتى لا يؤثر على تشغيل `npm.cmd run dev` لاحقًا في نفس الجلسة.
* **بديل (بناء Next.js في وضع Node SSR بدل التصدير الثابت):**
  ```powershell
  cd d:\My-Important-Projectes\MNIS\mnis-portal; Remove-Item Env:FIREBASE_STATIC_EXPORT -ErrorAction SilentlyContinue; npm.cmd run build
  ```

---

### الخطوة 4.3: بناء تطبيق المواطن للويب (`mnis_app/build/web`)
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter build web --release
```
* **ماذا يفعل؟** يبني نسخة الويب الإنتاجية في `mnis_app\build\web`، وفي وضع Release يربطها `env.dart` تلقائيًا بـ `https://mnis-egypt-dev.web.app`.
* **إذا أردت تجربة البناء بتقنية WebAssembly (`--wasm`) أو تحديد عنوان API مخصص:**
  ```powershell
  cd d:\My-Important-Projectes\MNIS\mnis_app; flutter build web --release --wasm --dart-define=API_BASE_URL=https://mnis-egypt-dev.web.app
  ```

---

### الخطوة 4.4: بناء تطبيق المواطن لأندرويد (APK للتوزيع المباشر أو AppBundle للمتجر)

#### الخيار أ: بناء APK شامل لكل المعالجات + نسخه في جذر المشروع بالاسم المعتمد
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app
flutter build apk --release
Copy-Item "build\app\outputs\flutter-apk\app-release.apk" "..\MNIS-Citizen-PreFinal-v1.0.0.apk" -Force
```
* **ماذا يفعل؟**
  * يبني الـ APK النهائي الموقّع للإنتاج في `mnis_app\build\app\outputs\flutter-apk\app-release.apk` (مربوط تلقائيًا بالـ API السحابي `https://mnis-egypt-dev.web.app`).
  * ينسخه إلى `d:\My-Important-Projectes\MNIS\MNIS-Citizen-PreFinal-v1.0.0.apk` لسهولة مشاركته وتثبيته.

#### الخيار ب: بناء APKs أصغر حجماً لكل معالج على حدة (Split Per ABI)
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter build apk --release --split-per-abi
```
* **الناتج:** ينتج 3 ملفات APK أصغر حجمًا (`armeabi-v7a` و `arm64-v8a` و `x86_64`) في `build\app\outputs\flutter-apk\`.

#### الخيار ج: بناء Android App Bundle (`.aab`) للرفع على Google Play Store
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app; flutter build appbundle --release
```
* **الناتج:** ينشئ `mnis_app\build\app\outputs\bundle\release\app-release.aab`.

---

### الخطوة 4.5 (اختيارية): تثبيت الـ APK النهائي مباشرة على هاتف أندرويد موصول بـ USB
```powershell
adb devices -l
adb install -r "d:\My-Important-Projectes\MNIS\MNIS-Citizen-PreFinal-v1.0.0.apk"
```
* **ماذا يفعل؟** `-r` يثبت النسخة الجديدة فوق القديمة مع الحفاظ على بيانات التطبيق إن أمكن.
* **لو ظهر خطأ تعارض توقيع (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) عند التبديل من Debug إلى Release:**
  ```powershell
  adb uninstall com.kerolosadel.mnis_app; adb install "d:\My-Important-Projectes\MNIS\MNIS-Citizen-PreFinal-v1.0.0.apk"
  ```

---

## Flow 5: الرفع السحابي الكامل والتحقق الحي (Deploy & Live Check)

```mermaid
flowchart LR
    B["انتهى Flow 4 بنجاح"] --> D["firebase deploy الكامل أو المحدد"]
    D --> V1["فحص API Health السحابي"]
    D --> V2["فحص البوابة Portal 200 OK"]
    D --> V3["فحص تطبيق المواطن Web 200 OK"]
    V1 --> L{"هل الكل سليم؟"}
    V2 --> L
    V3 --> L
    L -- "نعم" --> S["انتقل إلى Flow 6 لمزامنة GitHub"]
    L -- "خطأ في الـ API" --> LOG["فحص سجلات Cloud Functions"]
```

### الخطوة 5.1: أمر الرفع الشامل لكل خدمات Firebase مرة واحدة (الأكثر استخدامًا)
```powershell
cd d:\My-Important-Projectes\MNIS
firebase deploy --project mnis-egypt-dev --only functions,hosting:portal,hosting:citizen-web,firestore,remoteconfig
```
* **ماذا يرفع هذا الأمر بالضبط؟**
  1. `functions`: يبني ويرفع `mnisApi` من مجلد `mnis-api` إلى Cloud Functions v2 (Node 22، إقليم `europe-west1`).
  2. `hosting:portal`: يرفع محتويات `mnis-portal/out` إلى `https://mnis-egypt-dev.web.app`.
  3. `hosting:citizen-web`: يرفع محتويات `mnis_app/build/web` إلى `https://mnis-egypt-dev-citizen.web.app`.
  4. `firestore`: يرفع قواعد الأمان `firestore.rules` والفهارس `firestore.indexes.json`.
  5. `remoteconfig`: يرفع إعدادات `remoteconfig.template.json`.

---

### الخطوة 5.2: أوامر الرفع الجزئي (عند تعديل جزء واحد فقط لتوفير الوقت)
* **رفع الـ Backend API فقط (`functions`):**
  ```powershell
  cd d:\My-Important-Projectes\MNIS; firebase deploy --project mnis-egypt-dev --only functions
  ```
* **رفع بوابة الكوادر والادمن فقط (`hosting:portal`):**
  ```powershell
  cd d:\My-Important-Projectes\MNIS; firebase deploy --project mnis-egypt-dev --only hosting:portal
  ```
* **رفع تطبيق المواطن ويب فقط (`hosting:citizen-web`):**
  ```powershell
  cd d:\My-Important-Projectes\MNIS; firebase deploy --project mnis-egypt-dev --only hosting:citizen-web
  ```
* **رفع قواعد وفهارس Firestore فقط:**
  ```powershell
  cd d:\My-Important-Projectes\MNIS; firebase deploy --project mnis-egypt-dev --only firestore
  ```
  *(أو القواعد فقط: `--only firestore:rules`، أو الفهارس فقط: `--only firestore:indexes`)*
* **رفع Remote Config فقط:**
  ```powershell
  cd d:\My-Important-Projectes\MNIS; firebase deploy --project mnis-egypt-dev --only remoteconfig
  ```
* **إنشاء رابط معاينة مؤقت (Preview Channel) للبوابة أو لتطبيق المواطن قبل النشر الرسمي:**
  ```powershell
  cd d:\My-Important-Projectes\MNIS; firebase hosting:channel:deploy preview-check --project mnis-egypt-dev --only portal --expires 7d
  ```

---

### الخطوة 5.3: التحقق الحي من السيرفرات بعد الرفع مباشرة (Post-Deploy Smoke Check)
```powershell
curl.exe -s -o NUL -w "PORTAL:%{http_code}`n" https://mnis-egypt-dev.web.app
curl.exe -s -o NUL -w "CITIZEN_WEB:%{http_code}`n" https://mnis-egypt-dev-citizen.web.app
curl.exe -s https://mnis-egypt-dev.web.app/health
curl.exe -s https://mnisapi-us3t3trtzq-ew.a.run.app/health
```
* **النتيجة المتوقعة:**
  * `PORTAL:200`
  * `CITIZEN_WEB:200`
  * رجوع JSON يحتوي `"status":"ok"` من كلا رابطي الـ `/health` (الأول يختبر Proxy الـ Hosting إلى Cloud Function، والثاني يختبر Cloud Run URL مباشرة).

**أو فحص شامل سريع بأمر Node واحد للتأكد من HTTP Status لكل الصفحات الحرجة:**
```powershell
@'
const urls = [
  ['PORTAL_HOME', 'https://mnis-egypt-dev.web.app'],
  ['PORTAL_ADMIN_USERS', 'https://mnis-egypt-dev.web.app/admin/users'],
  ['PORTAL_RECEPTION_REG', 'https://mnis-egypt-dev.web.app/reception/register'],
  ['PORTAL_RECEPTION_CITIZENS', 'https://mnis-egypt-dev.web.app/reception/citizens'],
  ['CITIZEN_WEB', 'https://mnis-egypt-dev-citizen.web.app'],
  ['API_HEALTH_PROXY', 'https://mnis-egypt-dev.web.app/health'],
  ['API_HEALTH_DIRECT', 'https://mnisapi-us3t3trtzq-ew.a.run.app/health'],
];
(async () => {
  for (const [name, url] of urls) {
    const res = await fetch(url);
    console.log(name, res.status, url);
  }
})();
'@ | node -
```

---

### الخطوة 5.4: متابعة سجلات السيرفر الحي عند حدوث أي خطأ (Cloud Logs)
```powershell
cd d:\My-Important-Projectes\MNIS; firebase functions:log --project mnis-egypt-dev --lines 50
```
* **ماذا يفعل؟** يجلب آخر 50 سطرًا من سجل تشغيل `mnisApi` على السحابة لمتابعة أي استثناءات أو طلبات فاشلة.

---

## Flow 6: حفظ التغييرات ومزامنة الـ 4 مستودعات على GitHub (`all.bat`)

المشروع يحتوي على مستودع رئيسي + 3 مستودعات فرعية (`api`, `portal`, `app`) عبر `git subtree`.

### الخطوة 6.1: فحص حالة الملفات قبل الحفظ والرفع
```powershell
cd d:\My-Important-Projectes\MNIS; git status -s
```
* **ماذا يفعل؟** يعرض كل الملفات المعدلة أو الجديدة للتأكد أنك لن ترفع ملفات حساسة أو ملفات بناء مؤقتة غير مرغوبة.

### الخطوة 6.2: المزامنة التلقائية الكاملة باستخدام `all.bat`
```powershell
cd d:\My-Important-Projectes\MNIS; .\all.bat "وصف واضح للتعديلات"
```
* **ماذا يفعل `all.bat` خطوة بخطوة؟**
  1. ينفذ `git add -A` ويحفظ التعديلات برسالة الـ Commit الممررة (أو رسالة افتراضية إذا لم تمرر رسالة).
  2. يرفع المستودع الرئيسي: `git push origin main`.
  3. يدفع مجلد `mnis-api` إلى الـ remote المسمى `api` عبر `git subtree push --prefix=mnis-api api main`.
  4. يدفع مجلد `mnis-portal` إلى الـ remote المسمى `portal` عبر `git subtree push --prefix=mnis-portal portal main`.
  5. يدفع مجلد `mnis_app` إلى الـ remote المسمى `app` عبر `git subtree push --prefix=mnis_app app main`.

### الخطوة 6.3: المزامنة اليدوية (في حال أردت رفع المستودع الرئيسي فقط أو فحص الـ Remotes)
```powershell
cd d:\My-Important-Projectes\MNIS
git remote -v
git add -A
git commit -m "update"
git push origin main
```

---

## Flow 7: مسارات الطوارئ وحل الأعطال الشائعة (Troubleshooting Flows)

### 7.1 مشكلة بورت محجوز (`EADDRINUSE` على `3001` أو `3000`)
**العرض:** السيرفر يرفض العمل لأن نسخة قديمة مازالت تعمل في الخلفية.
```powershell
Get-NetTCPConnection -LocalPort 3001,3000 -ErrorAction SilentlyContinue | Select-Object LocalPort, OwningProcess
```
ثم أوقف العملية بالـ `PID` الظاهر (مثلاً `12345`):
```powershell
Stop-Process -Id <PID> -Force
```
*(أو لإيقاف كل عمليات Node العالقة وقت التطوير المحلي: `Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force` ثم أعد تشغيل Flow 2).*

---

### 7.2 مشكلة كاش Next.js تالف أو صفحات قديمة تظهر بعد التعديل (`mnis-portal`)
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-portal
Remove-Item -Recurse -Force .next, out -ErrorAction SilentlyContinue
npm.cmd run dev
```

---

### 7.3 مشكلة فشل بناء أندرويد أو Gradle (`mnis_app`)
```powershell
cd d:\My-Important-Projectes\MNIS\mnis_app
flutter clean
flutter pub get
cd android; .\gradlew.bat --stop; cd ..
flutter build apk --release
```
* **ماذا يفعل؟** ينظف كاش Flutter و Gradle Daemon، ويعيد جلب الحزم ثم يبني من الصفر.
* **تذكير:** تأكد أن JDK 21+ موجود على المسار المحدد في `mnis_app\android\gradle.properties`: `C:/Program Files/Android/Android Studio/jbr`.

---

### 7.4 مشكلة عدم ظهور أو تعطل كاميرا الويب (Webcam) في صفحة الاستقبال
1. محليًا: تأكد من فتح الرابط عبر `http://localhost:3000` وليس عبر IP الشبكة `http://192.168.x.x:3000`.
2. على السيرفر: تأكد من فتح `https://mnis-egypt-dev.web.app` (بـ `https://`).
3. تأكد أن المتصفح أعطى إذن `Camera: Allow` بجانب شريط العنوان، وأن كاميرا أخرى (مثل Zoom/OBS) لا تحتكر الكاميرا.

---

### 7.5 فحص سريع وآمن لقراءة إحصائيات قاعدة البيانات بدون كشف أي أسرار
**الهدف:** التأكد أن الـ API المحلي متّصل بقاعدة البيانات وأن الجداول الأساسية فيها بيانات:
```powershell
cd d:\My-Important-Projectes\MNIS\mnis-api
@'
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  const [users, patients, appointments, visits] = await Promise.all([
    prisma.user.count(),
    prisma.patient.count(),
    prisma.appointment.count(),
    prisma.visit.count(),
  ]);
  console.log({ users, patients, appointments, visits });
  await prisma.$disconnect();
})();
'@ | node -
```
* **ماذا يفعل؟** يطبع أعداد حسابات النظام (`User`) والمواطنين (`Patient`) والمواعيد (`Appointment`) والزيارات (`Visit`) فقط كـ JSON للتأكد من صحة اتصال Prisma بقاعدة البيانات دون طباعة أي بيانات حساسة أو كلمات سر.
