param(
  [string]$Keystore = "ks-attendance-release.jks",
  [string]$Alias = "ksattendance"
)
keytool -genkeypair -v -keystore $Keystore -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias $Alias
if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
Write-Host "Created $Keystore with alias $Alias"
Write-Host "Back up this keystore and its passwords securely. Never commit it to Git."
