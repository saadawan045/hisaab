# Builds dist\hisaab-test.apk. Needs a JDK and the Android SDK packages platforms;android-36 and build-tools;36.1.0.
# The result is signed with a throwaway TEST key: fine for your own phones, not for release.
param([string]$Sdk = "$env:USERPROFILE\android-sdk")
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$bt = "$Sdk\build-tools\36.1.0"; $jar = "$Sdk\platforms\android-36\android.jar"
$tmp = Join-Path ([IO.Path]::GetTempPath()) 'hisaab-build'      # short path: Windows tools dislike long ones
if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
New-Item -ItemType Directory -Force "$tmp\classes", "$tmp\dex", "$root\dist" | Out-Null
Copy-Item -Recurse "$root\app" "$tmp\app"
function Step($name, [scriptblock]$do) { Write-Host $name; & $do; if ($LASTEXITCODE) { throw "$name failed" } }

Step 'Resources' { & "$bt\aapt2.exe" compile --dir "$tmp\app\res" -o "$tmp\res.zip" }
Step 'Package' { & "$bt\aapt2.exe" link -o "$tmp\base.apk" -I $jar --manifest "$tmp\app\AndroidManifest.xml" -A "$tmp\app\assets" --java "$tmp\app\src" "$tmp\res.zip" }
$sources = Get-ChildItem -Recurse "$tmp\app\src" -Filter *.java | ForEach-Object { $_.FullName }
Step 'Compile' { & javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar;$bt\core-lambda-stubs.jar" -d "$tmp\classes" $sources }
$classes = Get-ChildItem -Recurse "$tmp\classes" -Filter *.class | ForEach-Object { $_.FullName }
Step 'Dex' { & java -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 24 --lib $jar --output "$tmp\dex" $classes }
Step 'Add code' { Push-Location "$tmp\dex"; try { & "$bt\aapt.exe" add "$tmp\base.apk" classes.dex } finally { Pop-Location } }
Step 'Align' { & "$bt\zipalign.exe" -f 4 "$tmp\base.apk" "$tmp\aligned.apk" }
$key = "$env:USERPROFILE\.android\debug.keystore"                # Android's usual test key
if (-not (Test-Path $key)) {
    New-Item -ItemType Directory -Force (Split-Path $key) | Out-Null
    Step 'Test key' { & keytool -genkeypair -keystore $key -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Android Debug,O=Android,C=US' }
}
Step 'Sign' { & java -jar "$bt\lib\apksigner.jar" sign --ks $key --ks-pass pass:android --out "$root\dist\hisaab-test.apk" "$tmp\aligned.apk" }
Get-Item "$root\dist\hisaab-test.apk" | Select-Object Name, Length
