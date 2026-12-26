#!/usr/bin/env bash
# Builds tv-ads.apk with the Android SDK's own tools; the app uses no libraries.
# Needs: ANDROID_HOME with a platform and build-tools, and Java 17 or later.
# Optional: APP_URL puts the address in the app, so nobody types it on the TV.
# KEYSTORE and KEYSTORE_PASSWORD sign it with your own key. An update only installs over
# an app that was signed with the same key.
set -euo pipefail
cd "$(dirname "$0")"
out=build
rm -rf "$out" && mkdir -p "$out/res" "$out/gen" "$out/classes"
tools=$(ls -d "$ANDROID_HOME"/build-tools/*/ | grep -E '/[0-9.]+/$' | sort -V | tail -1)
platform=$(ls -d "$ANDROID_HOME"/platforms/android-*/ | grep -E 'android-[0-9]+/$' | sort -V | tail -1)
echo "Using $tools and $platform"

cp -r res/. "$out/res"
if [ -n "${APP_URL:-}" ]; then
  [[ "$APP_URL" =~ ^https?://[A-Za-z0-9.:-]+/?$ ]] || { echo "APP_URL must look like https://ads.example.com"; exit 1; }
  sed -i "s#<string name=\"address\" translatable=\"false\"></string>#<string name=\"address\" translatable=\"false\">${APP_URL%/}</string>#" "$out/res/values/values.xml"
fi

"$tools/aapt2" compile --dir "$out/res" -o "$out/res.zip"
"$tools/aapt2" link -I "$platform/android.jar" --manifest AndroidManifest.xml --java "$out/gen" -o "$out/base.apk" "$out/res.zip"
javac -Xlint:-options -source 11 -target 11 -classpath "$platform/android.jar" -d "$out/classes" $(find src "$out/gen" -name '*.java')
"$tools/d8" --release --min-api 23 --lib "$platform/android.jar" --output "$out" $(find "$out/classes" -name '*.class')
(cd "$out" && zip -q base.apk classes.dex)
"$tools/zipalign" -f 4 "$out/base.apk" "$out/aligned.apk"

if [ -z "${KEYSTORE:-}" ]; then
  KEYSTORE=$out/test.jks KEYSTORE_PASSWORD=tv-ads-test
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KEYSTORE_PASSWORD" -alias tvads -keyalg RSA -keysize 2048 -validity 10000 -dname CN=TVAds
fi
export KEYSTORE_PASSWORD
"$tools/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASSWORD --out "$out/tv-ads.apk" "$out/aligned.apk"
"$tools/apksigner" verify "$out/tv-ads.apk"
ls -l "$out/tv-ads.apk"
