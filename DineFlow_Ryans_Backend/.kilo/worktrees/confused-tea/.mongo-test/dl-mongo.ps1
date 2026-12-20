$ErrorActionPreference = "Stop"
$url = "https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-9.0.4-signed.msi"
$out = "C:\Users\HP\Downloads\mongodb.msi"
$total = 966684672

$attempt = 0
while ($attempt -lt 40) {
    $attempt++
    $have = 0
    if (Test-Path $out) { $have = (Get-Item $out).Length }
    if ($have -ge $total) { break }
    try {
        $req = [System.Net.HttpWebRequest]::Create($url)
        $req.Timeout = 60000
        $req.ReadWriteTimeout = 120000
        if ($have -gt 0) { $req.AddRange($have) }
        $resp = $req.GetResponse()
        $stream = $resp.GetResponseStream()
        $fs = [System.IO.File]::Open($out, [System.IO.FileMode]::Append, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
        $buf = New-Object byte[] 1048576
        while ($true) {
            $read = $stream.Read($buf, 0, $buf.Length)
            if ($read -le 0) { break }
            $fs.Write($buf, 0, $read)
        }
        $fs.Close()
        $stream.Close()
        $resp.Close()
    } catch {
        Write-Output ("attempt {0} error: {1}" -f $attempt, $_.Exception.Message)
        Start-Sleep -Seconds 2
    }
    $now = (Get-Item $out).Length
    Write-Output ("attempt {0}: {1} / {2}" -f $attempt, $now, $total)
}

$final = (Get-Item $out).Length
if ($final -eq $total) { Write-Output "COMPLETE $final" } else { Write-Output "INCOMPLETE $final of $total" }
