param(
    [string]$BuildDirectory
)

$ErrorActionPreference = 'Stop'
$mobileRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$repoRoot = (Resolve-Path (Join-Path $mobileRoot '..')).Path
$buildRoot = Join-Path $env:SystemDrive 'ogb'
New-Item -ItemType Directory -Path $buildRoot -Force | Out-Null
if (-not $BuildDirectory) {
    $BuildDirectory = Join-Path $buildRoot 'm'
}
New-Item -ItemType Directory -Path $BuildDirectory -Force | Out-Null
$buildPath = (Resolve-Path -LiteralPath $BuildDirectory).Path
$rootPath = (Resolve-Path -LiteralPath $buildRoot).Path
if (-not $buildPath.StartsWith($rootPath + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Use an isolated short build directory inside the ogb folder.'
}

$androidSdk = $env:ANDROID_HOME
if (-not $androidSdk) { $androidSdk = $env:ANDROID_SDK_ROOT }
if (-not $androidSdk -or -not (Test-Path -LiteralPath $androidSdk)) { throw 'Install the Android SDK and configure ANDROID_HOME.' }
if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin/java.exe'))) {
    $installedJdk = 'C:\Program Files\Java\jdk-22'
    $studioJdk = 'C:\Program Files\Android\Android Studio\jbr'
    if (Test-Path -LiteralPath (Join-Path $installedJdk 'bin/java.exe')) { $env:JAVA_HOME = $installedJdk }
    elseif (Test-Path -LiteralPath (Join-Path $studioJdk 'bin/java.exe')) { $env:JAVA_HOME = $studioJdk }
    else { throw 'Configure JAVA_HOME to a compatible Android build JDK.' }
}
$tools = Get-ChildItem -LiteralPath (Join-Path $androidSdk 'build-tools') -Directory |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'apksigner.bat') } |
    Sort-Object Name -Descending | Select-Object -First 1
if (-not $tools) { throw 'Install Android SDK build tools.' }

# Copy source only. The local app uses a publishable key and USB-forwarded loopback URLs.
$envLines = Get-Content -LiteralPath (Join-Path $mobileRoot '.env.local') |
    Where-Object { $_ -match '^(EXPO_PUBLIC_SUPABASE_URL|EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY|EXPO_PUBLIC_API_URL)=' }
foreach ($name in @('EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_API_URL')) {
    $line = $envLines | Where-Object { $_ -like "$name=*" } | Select-Object -First 1
    if (-not $line -or ([uri]($line.Substring($name.Length + 1).Trim())).Host -notin @('127.0.0.1', 'localhost')) {
        throw 'The USB build requires loopback Supabase and backend URLs.'
    }
}
if (-not ($envLines | Where-Object { $_ -match '^EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=.+' })) { throw 'Set the local publishable key.' }

robocopy $mobileRoot $buildPath /E /XD node_modules .expo dist android ios .claude /XF '.env*' '*.log' /NFL /NDL /NJH /NJS /NP
if ($LASTEXITCODE -ge 8) { throw 'Could not copy app source.' }
$envLines | Set-Content -LiteralPath (Join-Path $buildPath '.env.local') -Encoding ASCII
$buildPath | Set-Content -LiteralPath (Join-Path $buildRoot 'current-build.txt')

Push-Location $buildPath
try {
    $env:OUTFIT_LOCAL_DEVICE_BUILD = '1'
    $env:EXPO_NO_TELEMETRY = '1'
    if (Test-Path -LiteralPath (Join-Path $buildPath 'node_modules')) {
        npm.cmd install --prefer-offline --no-audit --no-fund
    } else {
        npm.cmd ci --prefer-offline --no-audit --no-fund
    }
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    npx.cmd expo prebuild --platform android --no-install --no-clean
    if ($LASTEXITCODE -ne 0) { throw 'Expo prebuild failed.' }

    Push-Location (Join-Path $buildPath 'android')
    try {
        .\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain --no-daemon --max-workers=4
        if ($LASTEXITCODE -ne 0) { throw 'Android release assembly failed.' }
    } finally { Pop-Location }

    $apk = Join-Path $buildPath 'android/app/build/outputs/apk/release/app-release.apk'
    if (-not (Test-Path -LiteralPath $apk)) { throw 'The expected release APK was not generated.' }

    # Maintain the same private signing key for subsequent personal APK updates.
    $signingRoot = Join-Path $env:LOCALAPPDATA 'OutfitGeneratorSigning'
    New-Item -ItemType Directory -Path $signingRoot -Force | Out-Null
    $keystore = Join-Path $signingRoot 'personal-release.p12'
    $passwordFile = Join-Path $signingRoot 'personal-release.password'
    if (-not (Test-Path -LiteralPath $keystore)) {
        if (Test-Path -LiteralPath $passwordFile) { throw 'The key is missing. Restore the original signing key for installed app updates.' }
        $bytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $env:OUTFIT_SIGNING_PASSWORD = [Convert]::ToBase64String($bytes)
        Set-Content -LiteralPath $passwordFile -Value $env:OUTFIT_SIGNING_PASSWORD -Encoding ASCII
        & (Join-Path $env:JAVA_HOME 'bin/keytool.exe') -genkeypair -keystore $keystore -storetype PKCS12 -alias outfit-personal -keyalg RSA -keysize 2048 -validity 9125 -dname 'CN=Outfit Generator Personal' -storepass:env OUTFIT_SIGNING_PASSWORD -keypass:env OUTFIT_SIGNING_PASSWORD
        if ($LASTEXITCODE -ne 0) { throw 'Personal signing key generation failed.' }
    }
    if (-not (Test-Path -LiteralPath $passwordFile)) { throw 'Restore the password for the personal signing key.' }
    $env:OUTFIT_SIGNING_PASSWORD = (Get-Content -LiteralPath $passwordFile -Raw).Trim()
    $version = (Get-Content -LiteralPath (Join-Path $mobileRoot 'package.json') -Raw | ConvertFrom-Json).version
    $output = Join-Path $repoRoot 'output/android'
    New-Item -ItemType Directory -Path $output -Force | Out-Null
    $finalApk = Join-Path $output "OutfitGenerator-$version-arm64-usb.apk"
    & (Join-Path $tools.FullName 'apksigner.bat') sign --ks $keystore --ks-key-alias outfit-personal --ks-pass env:OUTFIT_SIGNING_PASSWORD --key-pass env:OUTFIT_SIGNING_PASSWORD --out $finalApk $apk
    if ($LASTEXITCODE -ne 0) { throw 'APK signing failed.' }
    & (Join-Path $tools.FullName 'apksigner.bat') verify --verbose --print-certs $finalApk
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
    Get-FileHash -LiteralPath $finalApk -Algorithm SHA256
    Write-Output "Personal APK: $finalApk"
    Write-Output "Keep the signing directory private and back it up: $signingRoot"
} finally {
    Remove-Item Env:OUTFIT_SIGNING_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:OUTFIT_LOCAL_DEVICE_BUILD -ErrorAction SilentlyContinue
    Pop-Location
}
