import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { resizePngFile } from './Icon';

const APK_ICON_SOURCE = 'input/icon.png';

export async function applyTheme(project: string): Promise<void> {
  await applyIcon(project);
  await applyBlackTheme(project);
}

async function applyIcon(androidProjectDir: string): Promise<void> {
  const icon = resolve(APK_ICON_SOURCE);
  if (!existsSync(icon)) return;
  const resDir = join(androidProjectDir, 'app/src/main/res');
  await Promise.all([
    resizePngFile(icon, join(resDir, 'mipmap-ldpi/ic_launcher.png'), 36),
    resizePngFile(icon, join(resDir, 'mipmap-mdpi/ic_launcher.png'), 48),
    resizePngFile(icon, join(resDir, 'mipmap-hdpi/ic_launcher.png'), 72),
    resizePngFile(icon, join(resDir, 'mipmap-xhdpi/ic_launcher.png'), 96),
    resizePngFile(icon, join(resDir, 'mipmap-xxhdpi/ic_launcher.png'), 144),
    resizePngFile(icon, join(resDir, 'mipmap-xxxhdpi/ic_launcher.png'), 192),
    resizePngFile(icon, join(resDir, 'mipmap-ldpi-v26/ic_launcher_foreground.png'), 81),
    resizePngFile(icon, join(resDir, 'mipmap-mdpi-v26/ic_launcher_foreground.png'), 108),
    resizePngFile(icon, join(resDir, 'mipmap-hdpi-v26/ic_launcher_foreground.png'), 162),
    resizePngFile(icon, join(resDir, 'mipmap-xhdpi-v26/ic_launcher_foreground.png'), 216),
    resizePngFile(icon, join(resDir, 'mipmap-xxhdpi-v26/ic_launcher_foreground.png'), 324),
    resizePngFile(icon, join(resDir, 'mipmap-xxxhdpi-v26/ic_launcher_foreground.png'), 432)
  ]);
}

async function applyBlackTheme(androidProjectDir: string): Promise<void> {
  const resDir = join(androidProjectDir, 'app/src/main/res');
  await Promise.all([
    rm(join(resDir, 'values/cdv_colors.xml'), { force: true }),
    rm(join(resDir, 'values/cdv_themes.xml'), { force: true }),
    rm(join(resDir, 'values-night/cdv_colors.xml'), { force: true }),
    rm(join(resDir, 'values-v34/cdv_colors.xml'), { force: true }),
    rm(join(resDir, 'values-night-v34/cdv_colors.xml'), { force: true })
  ]);

  const colors = `<resources xmlns:tools="http://schemas.android.com/tools">
    <color name="cdv_background_color">#000000</color>
    <color name="cdv_splashscreen_background">#000000</color>
  </resources>
  `;
  await Promise.all([
    writeXml(join(resDir, 'values/colors.xml'), colors),
    writeXml(
      join(resDir, 'values/themes.xml'),
      `<resources xmlns:tools="http://schemas.android.com/tools">
        <style name="Theme.App.SplashScreen" parent="Theme.SplashScreen">
          <item name="windowSplashScreenBackground">@color/cdv_splashscreen_background</item>
          <item name="windowSplashScreenAnimatedIcon">@drawable/empty_splash_icon</item>
          <item name="windowSplashScreenAnimationDuration">0</item>
          <item name="postSplashScreenTheme">@style/Theme.Cordova.App.DayNight</item>
          <item name="android:windowOptOutEdgeToEdgeEnforcement" tools:targetApi="35">true</item>
        </style>
        <style name="Theme.Cordova.App.DayNight" parent="Theme.AppCompat.DayNight.NoActionBar">
          <item name="android:windowBackground">@color/cdv_background_color</item>
          <item name="android:statusBarColor">@android:color/black</item>
          <item name="android:navigationBarColor">@android:color/black</item>
        </style>
      </resources>
      `
    ),
    writeXml(
      join(resDir, 'drawable/empty_splash_icon.xml'),
      `<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
        <size android:width="1dp" android:height="1dp" />
        <solid android:color="@android:color/transparent" />
      </shape>
      `
    )
  ]);
}

async function writeXml(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, 'utf8');
}
