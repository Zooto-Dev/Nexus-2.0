# Nexus 2.0 — Tally Helper (runs on the Tally computer; Windows PowerShell 5.1, nothing to install)
# What it does, every minute:
#   1. asks Nexus (nx-tally) for Tally jobs — voucher XML that Nexus built (invoice, debit note, purchase bill)
#   2. sends each to Tally (http://localhost:9000) and reports what Tally answered (created / the error)
#   3. Tally's own PDF of the voucher: when Accounts exports it from Tally into the PDF folder, the helper uploads it to
#      Nexus, which keeps it with the record and mails it to the vendor / customer (purchase in CC)
# It only talks OUT (to Nexus over HTTPS, and to Tally on this computer). No port is opened, no database key is kept here:
# only the helper key, in config.json next to this file, made once by the Super Admin in Nexus › Accounts › Tally Sync.
$ErrorActionPreference = 'Stop'
$Version = '1.8'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$CfgFile = Join-Path $Here 'config.json'
$LogFile = Join-Path $Here 'helper.log'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Log($m) { $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m; Add-Content -Path $LogFile -Value $line -Encoding UTF8; Write-Host $line
  if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 2MB) { Move-Item $LogFile ($LogFile + '.old') -Force } }

if (-not (Test-Path $CfgFile)) { Write-Host 'config.json is missing — run Setup.ps1 first.'; exit 1 }
$Cfg = Get-Content $CfgFile -Raw | ConvertFrom-Json
$Api = [string]$Cfg.api; $Key = [string]$Cfg.key; $Tally = [string]$Cfg.tally; $PdfDir = [string]$Cfg.pdf_folder
if (-not $Tally) { $Tally = 'http://localhost:9000' }
if (-not $PdfDir) { $PdfDir = Join-Path $Here 'pdf' }
$Every = 60; if ($Cfg.interval) { $Every = [int]$Cfg.interval }
$DoneDir = Join-Path $PdfDir 'sent'
New-Item -ItemType Directory -Force -Path $PdfDir, $DoneDir | Out-Null

function Nexus($body) {
  $json = $body | ConvertTo-Json -Depth 6 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  return Invoke-RestMethod -Uri $Api -Method Post -ContentType 'application/json; charset=utf-8' -Headers @{ 'x-helper-key' = $Key } -Body $bytes -TimeoutSec 60
}
function TallyPost([string]$xml) {
  $bytes = [Text.Encoding]::UTF8.GetBytes($xml)
  $r = Invoke-WebRequest -Uri $Tally -Method Post -Body $bytes -ContentType 'text/xml; charset=utf-8' -UseBasicParsing -TimeoutSec 120
  # Tally may answer without a text content type: then the body comes as bytes
  if ($r.Content -is [byte[]]) { return [Text.Encoding]::UTF8.GetString($r.Content) }
  return [string]$r.Content
}
function TallyUp() { try { $null = Invoke-WebRequest -Uri $Tally -UseBasicParsing -TimeoutSec 5; return $true } catch { return $false } }
# Tally's answer to an import: <CREATED>, <ALTERED>, <ERRORS>, <LINEERROR> …
function Verdict([string]$resp) {
  $num = { param($t) if ($resp -match "<$t>\s*(\d+)\s*</$t>") { [int]$Matches[1] } else { 0 } }
  $created = & $num 'CREATED'; $altered = & $num 'ALTERED'; $errors = & $num 'ERRORS'; $exc = & $num 'EXCEPTIONS'
  $lines = [regex]::Matches($resp, '<LINEERROR>([^<]*)</LINEERROR>') | ForEach-Object { $_.Groups[1].Value }
  $ok = (($created + $altered) -gt 0) -and ($errors -eq 0)
  $why = ($lines -join ' | ')
  if (-not $ok -and -not $why) { $why = "Tally: created $created, errors $errors, exceptions $exc" }
  return @{ ok = $ok; why = $why }
}

# ---- Tally's own print as a PDF, without anyone pressing a key ----
# Tally is asked for the voucher's print (PDF; else HTML, which Edge on this PC turns into a PDF). Every attempt is
# reported to Nexus (diag) so the method that works on this Tally can be fixed in the next version.
$Edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
$Tried = @{}
function Esc([string]$x) { return [Security.SecurityElement]::Escape($x) }
# Tally answers exports in UTF-16; read the raw bytes and decode them the right way
function Decode([byte[]]$raw) {
  if ($raw.Length -ge 2 -and $raw[0] -eq 0xFF -and $raw[1] -eq 0xFE) { return [Text.Encoding]::Unicode.GetString($raw, 2, $raw.Length - 2) }
  if ($raw.Length -ge 4 -and $raw[1] -eq 0 -and $raw[3] -eq 0) { return [Text.Encoding]::Unicode.GetString($raw) }
  return [Text.Encoding]::UTF8.GetString($raw)
}
function Plain([string]$t) { return ((($t -replace '<[^>]+>', ' ') -replace '&nbsp;|&#160;', ' ') -replace '\s+', ' ').Trim() }
function TryAutoPdf($j) {
  $diag = @(); $no = Esc ([string]$j.ref_no); $vt = Esc ([string]$j.vch_type); $d = ([string]$j.date) -replace '-', ''
  $tag = ([string]$j.ref_no) -replace '[^A-Za-z0-9]', '_'
  $digits = ([string]$j.ref_no) -replace '.*?(\d+)$', '$1'
  # 1) the Nexus add-on in Tally (NexusPrint.tdl): print exactly this voucher (by the id Tally gave when it was made) to a PDF
  $fn = 'NxPrintVch'
  foreach ($id in @('NxPing', '$$NxPing')) {
    try {
      $px = '<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Function</TYPE><ID>' + $id + '</ID></HEADER><BODY><DESC></DESC></BODY></ENVELOPE>'
      $pr = Invoke-WebRequest -Uri $Tally -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($px)) -ContentType 'text/xml; charset=utf-8' -UseBasicParsing -TimeoutSec 30
      $pa = Plain (Decode $pr.RawContentStream.ToArray()); $diag += ("PING {0}: {1}" -f $id, $pa.Substring(0, [Math]::Min(200, $pa.Length)))
      if ($pa -match 'NX-PONG') { if ($id -like '$$*') { $fn = '$$NxPrintVch' }; break }
    } catch { $diag += ("PING {0}: error {1}" -f $id, $_.Exception.Message) }
  }
  # inline TDL: the definitions travel inside the request itself (no add-on needed in Tally)
  if (-not ($diag -match 'NX-PONG')) {
    $inl = @(
      @{ n = 'inline-fn-action'; x = '<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Function</TYPE><ID>NxPing2</ID></HEADER><BODY><DESC><TDL><TDLMESSAGE><FUNCTION NAME="NxPing2"><RETURNS>String</RETURNS><ACTION>10 : RETURN : "NX-PONG"</ACTION></FUNCTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>' },
      @{ n = 'inline-fn-$$'; x = '<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Function</TYPE><ID>$$NxPing2</ID></HEADER><BODY><DESC><TDL><TDLMESSAGE><FUNCTION NAME="NxPing2"><RETURNS>String</RETURNS><ACTION>10 : RETURN : "NX-PONG"</ACTION></FUNCTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>' },
      @{ n = 'inline-collection'; x = ('<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>NxOneVch</ID></HEADER><BODY><DESC><TDL><TDLMESSAGE><COLLECTION NAME="NxOneVch"><TYPE>Voucher</TYPE><FETCH>MasterID, VoucherNumber, VoucherTypeName</FETCH><FILTER>NxIsVch</FILTER></COLLECTION><SYSTEM TYPE="Formulae" NAME="NxIsVch">$MasterID = ' + [string]$j.vchid + '</SYSTEM></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>') }
    )
    foreach ($t in $inl) {
      try {
        $ir = Invoke-WebRequest -Uri $Tally -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($t.x)) -ContentType 'text/xml; charset=utf-8' -UseBasicParsing -TimeoutSec 30
        $ia = Plain (Decode $ir.RawContentStream.ToArray()); $diag += ("INLINE {0}: {1}" -f $t.n, $ia.Substring(0, [Math]::Min(250, $ia.Length)))
      } catch { $diag += ("INLINE {0}: error {1}" -f $t.n, $_.Exception.Message) }
    }
  }
  if (-not ($diag -match 'NX-PONG')) {
    # Tally writes add-on errors to tdlerr.log in its program folder
    $logs = @("$env:ProgramFiles\TallyPrime\tdlerr.log", "${env:ProgramFiles(x86)}\TallyPrime\tdlerr.log", "$env:ProgramFiles\TallyPrimeEdu\tdlerr.log", 'C:\TallyPrime\tdlerr.log') + (Get-ChildItem -Path "$env:ProgramFiles", 'C:\' -Filter tdlerr.log -Recurse -Depth 2 -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    $lf = $logs | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if ($lf) { $lt = (Get-Content $lf -Raw -ErrorAction SilentlyContinue); $diag += ('TDLERR ' + $lf + ': ' + ($lt -replace '\s+', ' ').Substring(0, [Math]::Min(1200, ($lt -replace '\s+', ' ').Length))) } else { $diag += 'TDLERR: no tdlerr.log found' }
  }
  if ($j.vchid) {
    $target = Join-Path $PdfDir ($tag + '.pdf'); if (Test-Path $target) { Remove-Item $target -Force -ErrorAction SilentlyContinue }
    $fx = '<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Function</TYPE><ID>' + $fn + '</ID></HEADER><BODY><DESC><FUNCPARAMLIST>' +
      '<PARAM>' + (Esc ([string]$j.vchid)) + '</PARAM><PARAM>' + (Esc $target) + '</PARAM></FUNCPARAMLIST></DESC></BODY></ENVELOPE>'
    try {
      $r = Invoke-WebRequest -Uri $Tally -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($fx)) -ContentType 'text/xml; charset=utf-8' -UseBasicParsing -TimeoutSec 90
      $ans = Plain (Decode $r.RawContentStream.ToArray())
      for ($i = 0; $i -lt 10 -and -not (Test-Path $target); $i++) { Start-Sleep -Seconds 1 }
      $diag += ("ADDON/NxPrintVch id {0}: {1}; file: {2}" -f $j.vchid, $ans.Substring(0, [Math]::Min(300, $ans.Length)), $(if (Test-Path $target) { 'yes' } else { 'none' }))
      if (Test-Path $target) { $pb = [IO.File]::ReadAllBytes($target); Move-Item $target (Join-Path $DoneDir (Split-Path $target -Leaf)) -Force; if ([Text.Encoding]::ASCII.GetString($pb, 0, 5) -eq '%PDF-') { return @{ pdf = $pb; diag = $diag } } }
      if ($ans -match 'NX-OK|NX-NOT-FOUND|NX-DONE') { return @{ pdf = $null; diag = $diag } }   # the add-on is there: no need for the slow guesses below
    } catch { $diag += ('ADDON/NxPrintVch: error ' + $_.Exception.Message) }
  }
  # 2) without the add-on: guesses at Tally's own reports (kept to learn what this Tally answers)
  $reports = @('Printed Invoice')
  foreach ($fmt in @('PDF', 'HTML')) {
    foreach ($rep in $reports) {
      $target = Join-Path $PdfDir ($tag + '.pdf')
      if (Test-Path $target) { Remove-Item $target -Force -ErrorAction SilentlyContinue }
      $xml = '<ENVELOPE><HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER><BODY><EXPORTDATA><REQUESTDESC><REPORTNAME>' + (Esc $rep) + '</REPORTNAME><STATICVARIABLES>' +
        '<SVEXPORTFORMAT>$$SysName:' + $fmt + '</SVEXPORTFORMAT>' + $(if ($d) { '<SVFROMDATE>' + $d + '</SVFROMDATE><SVTODATE>' + $d + '</SVTODATE>' } else { '' }) +
        '<VOUCHERTYPENAME>' + $vt + '</VOUCHERTYPENAME><SVVOUCHERTYPE>' + $vt + '</SVVOUCHERTYPE><VOUCHERNUMBER>' + $no + '</VOUCHERNUMBER><SVVOUCHERNUMBER>' + $no + '</SVVOUCHERNUMBER>' +
        $(if ($fmt -eq 'PDF') { '<SVEXPORTLOCATION>' + (Esc $PdfDir) + '</SVEXPORTLOCATION><SVPRINTFILENAME>' + (Esc $target) + '</SVPRINTFILENAME><SVOPENFILEAFTEREXPORT>No</SVOPENFILEAFTEREXPORT>' } else { '' }) +
        '</STATICVARIABLES></REQUESTDESC></EXPORTDATA></BODY></ENVELOPE>'
      try {
        $t0 = Get-Date
        $r = Invoke-WebRequest -Uri $Tally -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($xml)) -ContentType 'text/xml; charset=utf-8' -UseBasicParsing -TimeoutSec 90
        $raw = $r.RawContentStream.ToArray()
        $head = [Text.Encoding]::ASCII.GetString($raw, 0, [Math]::Min(5, $raw.Length))
        if ($head -eq '%PDF-') { $diag += "$fmt/${rep}: PDF in the answer"; return @{ pdf = $raw; diag = $diag } }
        $txt = Decode $raw; $pl = Plain $txt
        if ($pl -match '\?{20}') { $pl = 'hex ' + (($raw[0..([Math]::Min(31, $raw.Length - 1))] | ForEach-Object { $_.ToString('x2') }) -join ' ') }
        $hasNo = ($pl -match [regex]::Escape([string]$j.ref_no)) -or ($digits -and $pl -match ('\b0*' + $digits + '\b') -and $pl -match 'Debit|Invoice|Note')
        # a PDF Tally wrote to the folder (named by us, or any new PDF since the request)
        Start-Sleep -Seconds 2
        $f = if (Test-Path $target) { Get-Item $target } else { Get-ChildItem -Path $PdfDir -Filter *.pdf -File | Where-Object { $_.LastWriteTime -ge $t0.AddSeconds(-2) } | Sort-Object LastWriteTime | Select-Object -Last 1 }
        $diag += ("{0}/{1}: {2} bytes; number in it: {3}; file: {4}; text: {5}" -f $fmt, $rep, $raw.Length, $hasNo, $(if ($f) { $f.Name } else { 'none' }), $pl.Substring(0, [Math]::Min(300, $pl.Length)))
        if ($f) { $pb = [IO.File]::ReadAllBytes($f.FullName); Move-Item $f.FullName (Join-Path $DoneDir $f.Name) -Force; if ([Text.Encoding]::ASCII.GetString($pb, 0, 5) -eq '%PDF-') { $diag += "PDF file written by Tally"; return @{ pdf = $pb; diag = $diag } } }
        if ($fmt -eq 'HTML' -and $Edge -and $hasNo -and $txt -match '<(html|table|body)') {
          $tmpH = Join-Path $env:TEMP ('nx_' + $j.id + '.html'); $tmpP = Join-Path $env:TEMP ('nx_' + $j.id + '.pdf')
          [IO.File]::WriteAllText($tmpH, ($txt -replace 'charset="?utf-16"?', 'charset="utf-8"'), (New-Object Text.UTF8Encoding $true))
          & $Edge --headless --disable-gpu --no-pdf-header-footer "--print-to-pdf=$tmpP" $tmpH 2>$null | Out-Null; Start-Sleep -Seconds 5
          if (Test-Path $tmpP) { $pb = [IO.File]::ReadAllBytes($tmpP); Remove-Item $tmpH, $tmpP -Force -ErrorAction SilentlyContinue; $diag += "HTML/$rep turned into a PDF by Edge"; return @{ pdf = $pb; diag = $diag } }
        }
      } catch { $diag += ("{0}/{1}: error {2}" -f $fmt, $rep, $_.Exception.Message) }
    }
  }
  return @{ pdf = $null; diag = $diag }
}

Log "Nexus Tally Helper $Version started on $env:COMPUTERNAME — Tally $Tally — PDF folder $PdfDir"
while ($true) {
  try {
    $up = TallyUp
    $res = Nexus @{ action = 'poll'; host = $env:COMPUTERNAME; version = $Version; tally = $(if ($up) { "$Tally up" } else { "$Tally DOWN" }) }
    foreach ($j in @($res.jobs)) {
      if (-not $j) { continue }
      # 1) a new voucher → Tally
      if ($j.status -eq 'queued') {
        if (-not $up) { continue }   # Tally closed: the job waits
        try {
          if ($j.masters) { $null = TallyPost $j.masters; Start-Sleep -Milliseconds 800 }
          $resp = TallyPost $j.vch; $v = Verdict $resp
          $null = Nexus @{ action = 'result'; id = $j.id; ok = [bool]$v.ok; error = $v.why; response = $resp.Substring(0, [Math]::Min(3000, $resp.Length)) }
          Log ("{0} {1}: {2}" -f $j.kind, $j.ref_no, $(if ($v.ok) { 'created in Tally' } else { 'ERROR ' + $v.why }))
        } catch { $null = Nexus @{ action = 'result'; id = $j.id; ok = $false; error = 'Helper could not reach Tally: ' + $_.Exception.Message }; Log "Tally error on $($j.ref_no): $($_.Exception.Message)" }
      }
      # 2) Tally's PDF of a voucher that is in Tally: picked up from the PDF folder
      elseif ($j.status -eq 'sent' -and $j.want_pdf) {
        # first: ask Tally itself (once per job), then the PDF folder as before
        # tried at most every 5 minutes per job (a voucher may need a moment in Tally, or the method may be fixed meanwhile)
        # automatic printing from Tally is OFF: asking Tally to print by itself crashed it (c0000005). Only the PDF folder is used.
        if ($false) {
          $Tried[$j.id] = Get-Date
          $a = TryAutoPdf $j
          try { $null = Nexus @{ action = 'diag'; id = $j.id; diag = ($a.diag -join "`n") } } catch { }
          if ($a.pdf) {
            $r = Nexus @{ action = 'pdf'; id = $j.id; pdf = [Convert]::ToBase64String($a.pdf) }
            Log ("{0} {1}: Tally PDF made automatically and sent to Nexus {2}" -f $j.kind, $j.ref_no, $r.mail); continue
          }
          Log ("{0} {1}: Tally did not give a PDF by itself — waiting for an export in the pdf folder" -f $j.kind, $j.ref_no)
        }
        $since = if ($j.sent_at) { [datetime]::Parse($j.sent_at).ToLocalTime().AddMinutes(-2) } else { (Get-Date).AddDays(-1) }
        $tag = ([string]$j.ref_no) -replace '[^A-Za-z0-9]', ''
        $tail = if ($tag.Length -ge 4) { $tag.Substring($tag.Length - 4) } else { $tag }
        $files = Get-ChildItem -Path $PdfDir -Filter *.pdf -File | Where-Object { $_.LastWriteTime -ge $since } | Sort-Object LastWriteTime
        # the file name carries the voucher number (Tally's export name), or at least its last 4 digits
        $f = $files | Where-Object { (($_.BaseName -replace '[^A-Za-z0-9]', '') -like "*$tag*") } | Select-Object -First 1
        if (-not $f) { $f = $files | Where-Object { (($_.BaseName -replace '[^A-Za-z0-9]', '') -like "*$tail") } | Select-Object -First 1 }
        if ($f) {
          $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($f.FullName))
          $r = Nexus @{ action = 'pdf'; id = $j.id; pdf = $b64 }
          Move-Item $f.FullName (Join-Path $DoneDir ($f.Name)) -Force
          Log ("{0} {1}: Tally PDF sent to Nexus {2}" -f $j.kind, $j.ref_no, $r.mail)
        }
      }
    }
  } catch { Log ('Poll failed: ' + $_.Exception.Message) }
  Start-Sleep -Seconds $Every
}
