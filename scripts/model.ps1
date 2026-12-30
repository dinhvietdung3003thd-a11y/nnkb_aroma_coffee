$ErrorActionPreference = 'Stop'
$revision = '761b726dd34fb83930e26aab4e9ac3899aa1fa78'
$target = Join-Path $PSScriptRoot '../.local/models/e5'
[IO.Directory]::CreateDirectory($target) | Out-Null
$files = @{
  'onnx/model_quantized.onnx' = 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193'
  'tokenizer.json' = '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'
}
foreach ($entry in $files.GetEnumerator()) {
  $file = Join-Path $target (Split-Path $entry.Key -Leaf)
  if ((Test-Path $file) -and (Get-FileHash $file).Hash -eq $entry.Value) { continue }
  curl.exe --retry 2 -fsSL "https://huggingface.co/Xenova/multilingual-e5-small/resolve/$revision/$($entry.Key)?download=true" -o "$file.part"
  if ($LASTEXITCODE -or (Get-FileHash "$file.part").Hash -ne $entry.Value) {throw "Invalid model file $file"}
  Move-Item -LiteralPath "$file.part" -Destination $file -Force
}
