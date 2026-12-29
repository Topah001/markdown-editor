$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$html = Get-Content -Raw (Join-Path $root 'index.html')
$js = (Get-Content -Raw (Join-Path $root 'app.js')) + (Get-Content -Raw (Join-Path $root 'markdown.js')) + (Get-Content -Raw (Join-Path $root 'library.js'))
foreach ($marker in @('markdown-input', 'preview', 'localStorage', 'escapeHtml', 'https?:', 'draftspace.markdown.v1')) { if (($html + $js) -notmatch [regex]::Escape($marker)) { throw "Missing expected editor feature: $marker" } }
foreach ($file in @('markdown.js', 'library.js', 'app.js')) { if ($html -notmatch [regex]::Escape($file)) { throw "index.html does not load $file" } }
Write-Output 'Draftspace smoke checks passed.'
