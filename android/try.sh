#!/usr/bin/env bash
# Runs the app on an Android TV emulator against a server on this machine, then restarts
# the emulator and checks that the app opened by itself. Pictures go to android/build/try.
# Usage: APP_URL=http://10.0.2.2:8080 android/build.sh && android/try.sh   (10.0.2.2 is this machine)
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
image="system-images;android-34;android-tv;x86"
mkdir -p build/try
(yes || true) | sdkmanager --install emulator "$image" >/dev/null
echo no | avdmanager create avd --force -n tv -k "$image" -d tv_1080p
emulator -avd tv -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect -memory 3072 >build/try/emulator.log 2>&1 &
trap 'adb emu kill || true' EXIT

booted() {
  timeout 300 adb wait-for-device
  for _ in $(seq 150); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && return; sleep 2; done
  echo "The emulator did not start"; exit 1
}
in_front() { adb shell dumpsys activity activities | grep -E 'ResumedActivity' || true; }

booted
adb install -r build/tv-ads.apk
adb shell appops set com.tvads.player SYSTEM_ALERT_WINDOW allow
adb shell am start -n com.tvads.player/.PlayerActivity
sleep 25
in_front
adb exec-out screencap -p >build/try/1-opened.png

adb reboot
sleep 15
booted
for _ in $(seq 30); do in_front | grep -q com.tvads.player && break; sleep 2; done
sleep 25
in_front
adb exec-out screencap -p >build/try/2-after-restart.png
in_front | grep -q com.tvads.player || { echo "The app did not open by itself"; exit 1; }
echo "The app opened by itself after the restart"
