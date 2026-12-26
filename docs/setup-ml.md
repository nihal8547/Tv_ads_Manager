# സെറ്റപ്പ് ഗൈഡ്

## 1. സെർവർ

വേണ്ടത്: Docker ഉള്ള ഒരു Linux സെർവർ (തുടങ്ങാൻ 2 CPU, 4 GB മെമ്മറി മതി), 80, 443 പോർട്ടുകൾ തുറന്നത്, ആ സെർവറിലേക്ക് പോയിന്റ് ചെയ്ത ഒരു ഡൊമെയ്ൻ.

```bash
git clone https://github.com/nihal8547/Tv_ads_Manager.git
cd Tv_ads_Manager
cp .env.example .env
nano .env
docker compose up -d --build
```

`.env`-ൽ ഇവ പൂരിപ്പിക്കുക:

| പേര് | എന്ത് |
| --- | --- |
| `SITE_ADDRESS` | ഡൊമെയ്ൻ മാത്രം, ഉദാ: `ads.example.com` |
| `APP_URL` | `https://` ചേർത്ത് അതേ ഡൊമെയ്ൻ |
| `POSTGRES_PASSWORD` | ഡാറ്റാബേസ് പാസ്‌വേഡ്. `openssl rand -hex 24` ഉപയോഗിച്ച് ഉണ്ടാക്കാം |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | ആദ്യത്തെ Super Admin ലോഗിൻ (പാസ്‌വേഡ് 8 അക്ഷരമെങ്കിലും) |

https സർട്ടിഫിക്കറ്റ് തനിയെ വരും. `.env` ഫയൽ GitHub-ലേക്ക് പോകില്ല.

## 2. റെസ്റ്റോറന്റ് ചേർക്കൽ

1. `https://നിങ്ങളുടെ-ഡൊമെയ്ൻ` തുറന്ന് Super Admin ആയി ലോഗിൻ ചെയ്യുക.
2. **Add tenant** അമർത്തി റെസ്റ്റോറന്റിന്റെ പേര്, അഡ്മിന്റെ ഇമെയിൽ, എത്ര സ്ക്രീൻ എന്നിവ കൊടുക്കുക.
3. വരുന്ന ലിങ്ക് അഡ്മിന് WhatsApp-ൽ അയക്കുക. അവർ അതിൽ സ്വന്തം പാസ്‌വേഡ് സെറ്റ് ചെയ്യും.

## മാസവരി

Super Admin → റെസ്റ്റോറന്റ് തുറന്ന് **Change price**-ൽ മാസത്തെ വില മാറ്റാം. തുടക്കത്തിൽ 99 QAR ആയിരിക്കും. പണം കിട്ടുമ്പോൾ **Mark as paid** അമർത്തുക. അടയ്ക്കാനുള്ളവർ Tenants പേജിലെ **To collect**-ൽ വരും. അടച്ചില്ലെങ്കിലും പരസ്യം തനിയെ നിൽക്കില്ല; നിർത്തണമെങ്കിൽ **Suspend tenant** ഉപയോഗിക്കുക.

## 3. TV കണക്റ്റ് ചെയ്യൽ (ഒരു തവണ മാത്രം)

1. TV-യിൽ `https://നിങ്ങളുടെ-ഡൊമെയ്ൻ/tv` തുറക്കുക. QR കോഡും 6 അക്ഷര കോഡും കാണാം.
2. ഫോണിൽ **Screens → Add screen**, സ്ക്രീനിന് പേര് കൊടുത്ത് QR സ്കാൻ ചെയ്യുക, അല്ലെങ്കിൽ കോഡ് ടൈപ്പ് ചെയ്യുക.
3. പിന്നീട് ആ TV കോഡ് ചോദിക്കില്ല.

## 4. പരസ്യം ചേർക്കൽ

**Ads → Add ad**, ചിത്രമോ വീഡിയോയോ തിരഞ്ഞെടുക്കുക, സ്ക്രീനിന് ചേർത്ത് വെക്കുക, **Save and show on TV**.

ഒരേ സമയം എല്ലാ സ്ക്രീനിലും വ്യത്യസ്ത പരസ്യം വേണമെങ്കിൽ, സ്ക്രീനുകളുടെ എണ്ണത്തേക്കാൾ കൂടുതൽ പരസ്യങ്ങൾ ഓൺ ആക്കി വെക്കുക.

## 5. TV ഓൺ ആകുമ്പോൾ തനിയെ പരസ്യം വരാൻ

ഇതിന് ചെറിയ Android TV ആപ്പ് വേണം. Android TV, Google TV, അല്ലെങ്കിൽ HDMI-യിൽ കുത്തുന്ന Android TV box എന്നിവയിൽ പ്രവർത്തിക്കും.

1. GitHub റെപ്പോയിൽ **Settings → Secrets and variables → Actions → Variables**-ൽ `APP_URL` ചേർക്കുക.
2. **Actions → Android TV app → Run workflow**. തീർന്നാൽ **Artifacts**-ൽ നിന്ന് APK ഡൗൺലോഡ് ചെയ്യുക.
3. TV-യിൽ ഇൻസ്റ്റാൾ ചെയ്ത് ഒരു തവണ തുറക്കുക, "display over other apps" അനുവദിക്കുക.

വീട്ടിലേക്കുള്ള Samsung, LG TV-കൾ ഒരു ആപ്പും തനിയെ തുറക്കാൻ അനുവദിക്കില്ല. അവയിൽ ഒരു Android TV box ഉപയോഗിക്കുക.

### ഫുൾ സ്ക്രീൻ

Android TV ആപ്പ് എപ്പോഴും ഫുൾ സ്ക്രീൻ ആണ്, ലിങ്ക് ബാർ ഉണ്ടാകില്ല. TV-യിലെ സാധാരണ ബ്രൗസറിൽ പേജ് തുറന്ന ശേഷം റിമോട്ടിലെ **OK** ഒരു തവണ അമർത്തണം; TV ഓഫ് ആക്കി ഓൺ ആക്കിയാൽ വീണ്ടും അമർത്തണം. ഇത് ബ്രൗസറുകളുടെ നിയമമാണ്.

## 6. പുതിയ പതിപ്പ്, ബാക്കപ്പ്

```bash
git pull && docker compose up -d --build
```

```bash
mkdir -p backups
docker compose exec -T postgres pg_dump -U tvads -Fc tvads > backups/tvads.dump
docker compose exec -T service tar -C /data/media -cf - . > backups/media.tar
```

`docker compose down -v` ഓടിക്കരുത്: എല്ലാ ഡാറ്റയും മായും.
