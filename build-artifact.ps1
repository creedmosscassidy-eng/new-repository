# Builds artifact.html (the copy published on claude.ai) from index.html (the copy you can email/open as a file).
# Edit index.html only, then run:  powershell -ExecutionPolicy Bypass -File .\build-artifact.ps1
# The claude.ai page adds its own <html>/<head>/<body> frame, so this strips those tags and the charset/viewport metas.
$dir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$html = [IO.File]::ReadAllText((Join-Path $dir 'index.html'))
$out  = $html `
  -replace '(?i)<!doctype html>\s*', '' `
  -replace '(?i)<html[^>]*>\s*', '' `
  -replace '(?i)</html>\s*', '' `
  -replace '(?i)<head>\s*', '' `
  -replace '(?i)</head>\s*', '' `
  -replace '(?i)<body>\s*', '' `
  -replace '(?i)</body>\s*', '' `
  -replace '(?i)<meta charset="utf-8">\s*', '' `
  -replace '(?i)<meta name="viewport"[^>]*>\s*', ''
[IO.File]::WriteAllText((Join-Path $dir 'artifact.html'), $out, (New-Object Text.UTF8Encoding($false)))
"artifact.html written ($([math]::Round($out.Length / 1KB)) KB)"
