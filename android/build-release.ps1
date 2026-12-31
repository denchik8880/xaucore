<#
  XAUCORE для Android: релиз своего приложения (android/ в проекте). Собирает, подписывает КЛЮЧОМ V1
  (C:\xcbuild\pwab-pkg\signing.keystore, alias xaucore), проверяет подпись и кладёт результат в C:\xcbuild\release.
  Тот же ключ и больший versionCode: Android ставит новую версию поверх v1, данные и значок на экране остаются.

  Запуск:
      powershell -ExecutionPolicy Bypass -File "<проект>\android\build-release.ps1"
  Ключи:
      -Version 1.1     следующий релиз: versionName 1.1 (можно и 1.0.1), versionCode на 1 больше (пишется в android\version.properties)
      -Install         после проверки поставить на телефон, подключённый по USB (adb install -r)

  Пароли ключа скрипт спрашивает сам, ввод не виден, нигде не сохраняется и не печатается.
  (Для автосборки можно задать переменные XC_KS_PASS и XC_KEY_PASS, или файлы C:\xcbuild\secrets\ks.pass и key.pass.)
#>
param(
  [string]$Version = '',
  [switch]$Install,
  [switch]$NoPad,
  [string]$Keystore = 'C:\xcbuild\pwab-pkg\signing.keystore',
  [string]$Alias = 'xaucore',
  [string]$Tools = 'C:\xcbuild',
  # SHA-256 сертификата v1. Другой сертификат = Android не поставит поверх v1, скрипт остановится.
  [string]$ExpectedSha256 = '97:27:41:1D:71:CB:81:EA:85:ED:61:1D:F8:2F:F7:1D:6E:5A:E6:4A:37:A4:CD:BF:CF:6F:61:A1:7E:08:FD:CF'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2

$SRC  = $PSScriptRoot                                  # android\ в проекте (путь с кириллицей)
$WORK = "$Tools\xaucore-app"                           # копия для сборки: aapt2 и Java ломаются на кириллическом пути
$OUT  = "$Tools\release"
$SDK  = "$Tools\android-sdk"
$JDK  = "$Tools\jdk-17"
$BT   = "$SDK\build-tools\36.1.0"
$JAVA = "$JDK\bin\java.exe"
$APKSIGNER = "$BT\lib\apksigner.jar"
$PassDir = "$Tools\secrets"

$env:JAVA_HOME         = $JDK
$env:ANDROID_HOME      = $SDK
$env:ANDROID_SDK_ROOT  = $SDK
$env:ANDROID_USER_HOME = "$Tools\android-home"
$env:GRADLE_USER_HOME  = "$Tools\gradle-home"
$env:TEMP              = "$Tools\tmp"
$env:TMP               = "$Tools\tmp"
$env:Path              = "$JDK\bin;$env:Path"
foreach ($d in @($env:ANDROID_USER_HOME, $env:GRADLE_USER_HOME, $env:TEMP, $OUT, $WORK)) {
  if (-not (Test-Path $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
}

$script:SetPass = $false
function Clear-Pass { if ($script:SetPass) { Remove-Item Env:\XC_KS_PASS, Env:\XC_KEY_PASS -ErrorAction SilentlyContinue } }
function Stop-Build([string]$Message) {
  Clear-Pass
  Write-Host ''
  Write-Host "СТОП: $Message" -ForegroundColor Red
  exit 1
}
function Write-Step([string]$Message) { Write-Host ''; Write-Host "== $Message" -ForegroundColor Cyan }
function Invoke-Tool([string]$What, [string]$Exe, [string[]]$ArgList) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { & $Exe @ArgList; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  if ($code -ne 0) { Stop-Build "$What — код выхода $code" }
}
function Get-ToolOutput([string]$What, [string]$Exe, [string[]]$ArgList, [switch]$Quiet) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $lines = & $Exe @ArgList 2>&1 | ForEach-Object { "$_" }; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  if ($code -ne 0) { if (-not $Quiet) { $lines | ForEach-Object { Write-Host "   $_" } }; Stop-Build "$What — код выхода $code" }
  return ,@($lines)
}
function ConvertTo-Hex([string]$s) { return ($s -replace '[^0-9A-Fa-f]', '').ToLowerInvariant() }
function ConvertFrom-Secure([Security.SecureString]$s) {
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

# ---------------------------------------------------------------------------------------------------------------
Write-Step 'Проверка инструментов'
$need = @(
  @($JAVA, 'JDK 17'), @("$JDK\bin\jarsigner.exe", 'jarsigner'), @("$JDK\bin\keytool.exe", 'keytool'),
  @("$BT\zipalign.exe", 'build-tools;36.1.0 (zipalign)'), @($APKSIGNER, 'build-tools;36.1.0 (apksigner)'),
  @("$SDK\platforms\android-36\android.jar", 'platforms;android-36'),
  @($Keystore, 'ключ v1 (signing.keystore)'), @("$SRC\gradlew.bat", 'проект android\'), @("$SRC\version.properties", 'android\version.properties')
)
foreach ($n in $need) { if (-not (Test-Path -LiteralPath $n[0])) { Stop-Build "нет: $($n[1])`n      ($($n[0]))" } }
Write-Host '   JDK, Android SDK, ключ и проект на месте'

# ---------------------------------------------------------------------------------------------------------------
Write-Step 'Пароли ключа'
$ks = Join-Path $PassDir 'ks.pass'; $kp = Join-Path $PassDir 'key.pass'
if ((Test-Path -LiteralPath $ks) -and (Test-Path -LiteralPath $kp)) {
  $PassMode = 'file'; Write-Host "   из файлов в $PassDir (содержимое не показывается)"
} elseif ($env:XC_KS_PASS) {
  $PassMode = 'env'; if (-not $env:XC_KEY_PASS) { $env:XC_KEY_PASS = $env:XC_KS_PASS }; Write-Host '   из переменных XC_KS_PASS / XC_KEY_PASS'
} else {
  $PassMode = 'env'; $script:SetPass = $true
  $env:XC_KS_PASS = ConvertFrom-Secure (Read-Host -AsSecureString '   Пароль хранилища ключа (signing.keystore)')
  $k = ConvertFrom-Secure (Read-Host -AsSecureString '   Пароль ключа xaucore (Enter, если тот же)')
  $env:XC_KEY_PASS = $(if ($k) { $k } else { $env:XC_KS_PASS }); $k = $null
  if (-not $env:XC_KS_PASS) { Stop-Build 'пароль не введён' }
}
$ksArg  = $(if ($PassMode -eq 'file') { @('-storepass:file', $ks) } else { @('-storepass:env', 'XC_KS_PASS') })
$keyArg = $(if ($PassMode -eq 'file') { @('-keypass:file', $kp) } else { @('-keypass:env', 'XC_KEY_PASS') })
$apkKs  = $(if ($PassMode -eq 'file') { "file:$ks" } else { 'env:XC_KS_PASS' })
$apkKey = $(if ($PassMode -eq 'file') { "file:$kp" } else { 'env:XC_KEY_PASS' })
# неверный пароль - сразу, до сборки
$null = Get-ToolOutput 'неверный пароль хранилища (keytool -list)' "$JDK\bin\keytool.exe" (@('-J-Duser.language=en', '-list', '-keystore', $Keystore, '-alias', $Alias) + $ksArg) -Quiet
Write-Host '   пароль хранилища подошёл' -ForegroundColor Green

# ---------------------------------------------------------------------------------------------------------------
$vp = "$SRC\version.properties"
$vt = [IO.File]::ReadAllText($vp)
$code = [int]([regex]::Match($vt, '(?m)^VERSION_CODE=(\d+)').Groups[1].Value)
$name = [regex]::Match($vt, '(?m)^VERSION_NAME=(.+)$').Groups[1].Value.Trim()
if ($Version) {
  if ($Version -notmatch '^\d+\.\d+(\.\d+)?$') { Stop-Build "-Version ${Version}: нужна форма 1.1 или 1.0.1" }
  $code++; $name = $Version
  $vt = [regex]::Replace($vt, '(?m)^VERSION_CODE=\d+', "VERSION_CODE=$code")
  $vt = [regex]::Replace($vt, '(?m)^VERSION_NAME=.+$', "VERSION_NAME=$name")
  [IO.File]::WriteAllText($vp, $vt)
  Write-Host "   новая версия записана в android\version.properties"
}
Write-Host "   версия: $name (versionCode $code), пакет pro.xaucore.app"

# ---------------------------------------------------------------------------------------------------------------
Write-Step "Сборка (lint, APK и AAB без подписи) в $WORK"
$old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try { & robocopy $SRC $WORK /MIR /XD build .gradle /XF local.properties *.apk *.aab /NFL /NDL /NJH /NJS /NP | Out-Null; $rc = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
if ($rc -ge 8) { Stop-Build "копия проекта не удалась (robocopy $rc)" }
[IO.File]::WriteAllText("$WORK\local.properties", "sdk.dir=" + ($SDK -replace '\\', '\\\\' -replace ':', '\:') + "`n")
# ВЕС ПРИЛОЖЕНИЯ (владелец 2026-12-21: «мне нужно около 10мб… без фонов просто какую-то фигню накинуть к 10»). Само
# приложение весит ~46 КБ: всё содержимое грузится с xaucore.pro. В APK кладётся файл данных ~10 МБ: одни и те же
# байты в каждой сборке, приложение его не читает. Без него: -NoPad.
if (-not $NoPad) {
  $padDir = "$WORK\app\src\main\assets"
  New-Item -ItemType Directory -Force $padDir | Out-Null
  $pad = New-Object byte[] 9960000
  (New-Object System.Random 20270101).NextBytes($pad)
  [IO.File]::WriteAllBytes("$padDir\xaucore-data.bin", $pad)
  Write-Host "   файл данных в APK: 9,96 МБ"
}
Push-Location $WORK
try { Invoke-Tool 'gradle' "$WORK\gradlew.bat" @('--no-daemon', 'clean', 'lintRelease', 'assembleRelease', 'bundleRelease') } finally { Pop-Location }
$UNSIGNED_APK = "$WORK\app\build\outputs\apk\release\app-release-unsigned.apk"
$UNSIGNED_AAB = "$WORK\app\build\outputs\bundle\release\app-release.aab"
foreach ($f in @($UNSIGNED_APK, $UNSIGNED_AAB)) { if (-not (Test-Path -LiteralPath $f)) { Stop-Build "нет результата сборки: $f" } }

# ---------------------------------------------------------------------------------------------------------------
$APK = "$OUT\XAUCORE-$name.apk"; $AAB = "$OUT\XAUCORE-$name.aab"; $ALIGNED = "$WORK\app-aligned.apk"
foreach ($f in @($APK, "$APK.idsig", $AAB, $ALIGNED)) { if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Force } }
Write-Step 'Подпись APK (zipalign, apksigner v1+v2+v3)'
Invoke-Tool 'zipalign' "$BT\zipalign.exe" @('-p', '-f', '4', $UNSIGNED_APK, $ALIGNED)
Invoke-Tool 'apksigner sign' $JAVA @('-Xmx1024M', '-jar', $APKSIGNER, 'sign', '--ks', $Keystore, '--ks-key-alias', $Alias,
  '--ks-pass', $apkKs, '--key-pass', $apkKey,
  '--v1-signing-enabled', 'true', '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true', '--v4-signing-enabled', 'false',
  '--out', $APK, $ALIGNED)
Remove-Item -LiteralPath $ALIGNED -Force
Write-Step 'Подпись AAB для Google Play (jarsigner)'
Invoke-Tool 'jarsigner' "$JDK\bin\jarsigner.exe" (@('-J-Duser.language=en', '-keystore', $Keystore) + $ksArg + $keyArg +
  @('-sigalg', 'SHA256withRSA', '-digestalg', 'SHA-256', '-signedjar', $AAB, $UNSIGNED_AAB, $Alias))
Clear-Pass

# ---------------------------------------------------------------------------------------------------------------
Write-Step 'Проверка подписи: сертификат должен совпасть с v1'
$want = ConvertTo-Hex $ExpectedSha256; $bad = @()
$v = Get-ToolOutput 'apksigner verify' $JAVA @('-jar', $APKSIGNER, 'verify', '--verbose', '--print-certs', $APK)
$apkCerts = @($v | Where-Object { $_ -match 'certificate SHA-256 digest:\s*([0-9a-fA-F]{64})' } | ForEach-Object { ConvertTo-Hex (($_ -split ':')[-1]) } | Select-Object -Unique)
$v | Where-Object { $_ -match '^Verified using v[123] scheme' } | ForEach-Object { Write-Host "   APK: $_" }
if ($apkCerts.Count -ne 1) { $bad += "APK: подписантов $($apkCerts.Count), нужен 1" } elseif ($apkCerts[0] -ne $want) { $bad += "APK подписан другим сертификатом" } else { Write-Host '   APK: сертификат v1' -ForegroundColor Green }
$jv = Get-ToolOutput 'jarsigner -verify' "$JDK\bin\jarsigner.exe" @('-J-Duser.language=en', '-verify', $AAB)
if (-not ($jv -match 'jar verified')) { $bad += 'AAB: jarsigner -verify не подтвердил подпись' }
$kt = Get-ToolOutput 'keytool -printcert' "$JDK\bin\keytool.exe" @('-J-Duser.language=en', '-printcert', '-jarfile', $AAB)
$aabCerts = @($kt | Where-Object { $_ -match 'SHA256:\s*([0-9A-Fa-f:]{95})' } | ForEach-Object { ConvertTo-Hex ($_ -replace '^.*SHA256:\s*', '') } | Select-Object -Unique)
if ($aabCerts.Count -ne 1 -or $aabCerts[0] -ne $want) { $bad += 'AAB подписан не сертификатом v1' } else { Write-Host '   AAB: сертификат v1' -ForegroundColor Green }
if ($bad.Count -gt 0) {
  foreach ($f in @($APK, $AAB)) { if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Force } }
  $bad | ForEach-Object { Write-Host "   $_" -ForegroundColor Red }
  Stop-Build "подпись не та, файлы удалены. Ожидался сертификат v1 $ExpectedSha256"
}
$bd = Get-ToolOutput 'aapt2 dump badging' "$BT\aapt2.exe" @('dump', 'badging', $APK)
$bd | Where-Object { $_ -match "^package:|^targetSdkVersion|^sdkVersion" } | ForEach-Object { Write-Host "   $_" }

Write-Step 'Готово'
foreach ($f in @($APK, $AAB)) {
  Write-Host ("   {0}  ({1:N0} байт)  sha256 {2}" -f $f, (Get-Item -LiteralPath $f).Length, (Get-FileHash -Algorithm SHA256 -LiteralPath $f).Hash)
}
Write-Host ''
Write-Host "   APK - поставить на телефон (поверх v1). AAB - для Google Play."
if ($Install) {
  Write-Step 'Установка на телефон (adb install -r)'
  Invoke-Tool 'adb devices' "$Tools\platform-tools\adb.exe" @('devices')
  Invoke-Tool 'adb install' "$Tools\platform-tools\adb.exe" @('install', '-r', $APK)
}
$old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try { & "$WORK\gradlew.bat" -p $WORK --stop | Out-Null } finally { $ErrorActionPreference = $old }
exit 0
