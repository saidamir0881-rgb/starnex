$ErrorActionPreference = 'Stop'

function Read-HiddenValue([string]$Prompt) {
  $secureValue = Read-Host -Prompt $Prompt -AsSecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureValue)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  }
}

$botToken = Read-HiddenValue 'New bot token from BotFather'
$webhookSecret = Read-HiddenValue 'Vercel TELEGRAM_WEBHOOK_SECRET value'
if ([string]::IsNullOrWhiteSpace($botToken) -or [string]::IsNullOrWhiteSpace($webhookSecret)) {
  throw 'Bot token and webhook secret are required.'
}

$body = @{
  url = 'https://starnex-ten.vercel.app/api/telegram/webhook'
  secret_token = $webhookSecret
}
try {
  $result = Invoke-RestMethod -Method Post -Uri "https://api.telegram.org/bot$botToken/setWebhook" -Body $body -TimeoutSec 20
  if (-not $result.ok) { throw 'Telegram webhook setup failed.' }
  Write-Host 'Telegram webhook set successfully.' -ForegroundColor Green
} catch {
  Write-Error 'Webhook setup failed. Check the Vercel secrets, APP_URL, and deployment status.'
  exit 1
} finally {
  $botToken = $null
  $webhookSecret = $null
  $body = $null
}
