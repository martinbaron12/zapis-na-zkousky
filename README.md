<img src="assets/icon.svg" width="64" height="64" alt="">

# Zápis na zkoušky

Webová aplikace, kde se studenti v předem daný čas „o závod“ zapisují na termíny zkoušek.

- **Studenti** se přihlašují jen e-mailem (jednorázový 6místný kód nebo odkaz, bez hesla). Účet vznikne sám.
- **Odpočet** do otevření zápisu je synchronizovaný se serverem; tlačítka se odemknou přesně v čase otevření, bez obnovování stránky.
- **Férový závod:** kapacitu termínu hlídá zámek v databázi – ani 200 souběžných kliknutí na jedno místo nevytvoří víc rezervací, než je míst. Každý student má v jedné zkoušce nejvýše jeden termín.
- Student vidí své termíny a historii, může termín zrušit / přesunout (lze vypnout), přidat si ho do Google Kalendáře nebo stáhnout `.ics`.
- **Burza termínů:** student nabídne svůj termín výměnou za jeden či více obsazených termínů. Držitelé dostanou e-mail a na stránce zkoušky výměnu jedním klikem potvrdí; termíny se atomicky prohodí a oba dostanou e-mail. Funguje i po uzavření zápisu (dokud termíny neproběhnou), u zkoušky lze vypnout.
- **Admin** vytváří zkoušky, generuje termíny (rozsah dat, dny v týdnu, čas od–do, délka, pauza, kapacita), plánuje otevření a uzavření zápisu nebo ho otevře/uzavře tlačítkem, posílá pozvánky e-mailem (s tlačítkem „Přidat do Google Kalendáře“ na čas otevření), sleduje zapsané živě (s časem zápisu na milisekundy), zapisuje/ruší ručně, exportuje CSV pro Excel, duplikuje zkoušky a spravuje adminy.

Technologie: Next.js 16 (App Router), Postgres + Drizzle ORM, Tailwind CSS 4. Běží zdarma na Vercelu (Hobby) + Neon (Free).

## Nasazení na Vercel (zdarma)

1. Nahrajte repozitář na GitHub a ve Vercelu zvolte **Add New → Project → Import**.
2. V projektu otevřete **Storage → Create Database → Neon (Postgres)**, plán *Free*, region *Frankfurt*, a připojte ho k projektu. Vercel sám nastaví `DATABASE_URL` a `DATABASE_URL_UNPOOLED`.
3. V **Settings → Environment Variables** nastavte:

   | Proměnná | Hodnota |
   | --- | --- |
   | `AUTH_SECRET` | náhodný řetězec ≥ 32 znaků (`openssl rand -base64 32`) |
   | `ADMIN_EMAILS` | `mato.baron12@gmail.com,alica.kapakova@gmail.com` |
   | `SMTP_HOST` | `smtp.gmail.com` |
   | `SMTP_PORT` | `465` |
   | `SMTP_USER` | `alica.kapakova@gmail.com` |
   | `SMTP_PASSWORD` | heslo aplikace z Googlu (viz níže) |
   | `EMAIL_FROM` | `Zápis na zkoušky <alica.kapakova@gmail.com>` |
   | `APP_URL` | nepovinné – vlastní doména, např. `https://zapis.skola.cz` |

4. **Deploy.** Migrace databáze proběhnou automaticky při buildu (`vercel.json`).
5. Přihlaste se e-mailem z `ADMIN_EMAILS` – v hlavičce uvidíte **Administrace**. Admin je **výhradně** ten, kdo je v `ADMIN_EMAILS`; všechny ostatní účty jsou studenti.

### Gmail – heslo aplikace

E-maily (kódy, pozvánky, potvrzení) odcházejí přes Gmail, žádný vlastní e-mailový server není potřeba.

1. Účet Google → **Zabezpečení** → zapněte **Dvoufázové ověření**.
2. Otevřete <https://myaccount.google.com/apppasswords>, vytvořte heslo (název třeba „Zápis“).
3. 16místné heslo (bez mezer) vložte do `SMTP_PASSWORD`.

Limit Gmailu je zhruba 500 příjemců denně. Pro víc lze použít Resend s vlastní doménou (`RESEND_API_KEY`, viz `.env.example`).

## Lokální vývoj

```bash
npm install
docker compose up -d          # Postgres na localhost:5432 (nebo použijte URL z Neonu)
cp .env.example .env.local    # a upravte:
#   DATABASE_URL=postgres://postgres:postgres@localhost:5432/zapis
#   AUTH_SECRET=cokoli-alespon-32-znaku-dlouheho-pro-vyvoj
#   EMAIL_PROVIDER=console    # e-maily se neposílají, kód se ukáže na stránce
npm run db:migrate
npm run dev                   # http://localhost:3000
```

Testy: `npm test` (unit). Integrační test souběhu zápisu potřebuje prázdnou testovací databázi:
`TEST_DATABASE_URL=postgres://… npm test` (tabulky v ní smaže!).

Změna schématu: upravte `src/db/schema.ts` → `npm run db:generate` → `npm run db:migrate`.

## Jak to funguje

- **Stav zápisu** (nenaplánováno / brzy / otevřeno / uzavřeno) se počítá z časů `registration_opens_at` a `registration_closes_at` – není potřeba žádný cron.
- **Zápis** (`POST /api/exams/[id]/book`) běží v transakci: zamkne řádek termínu (`SELECT … FOR UPDATE`), spočítá aktivní rezervace a teprve pak zapíše. Jednu aktivní rezervaci na studenta a zkoušku navíc vynucuje unikátní index.
- **Stránka zkoušky** se dotazuje na živý stav (`/api/exams/[id]/live`) – během otevřeného zápisu každé ~3 s, jinak řídce; ~12 s před otevřením „probudí“ databázi, aby první kliky nečekaly na studený start.
- **Výměna na burze** zamkne oba termíny a obě rezervace ve stejném pořadí jako zápis (bez deadlocků), po zamčení vše znovu ověří a rezervace prohodí v jedné transakci. Nabídka, jejíž autor mezitím termín změnil, automaticky propadne.
- Časy se zadávají i zobrazují v pásmu `Europe/Prague` (správně přes letní/zimní čas); v databázi jsou v UTC.
