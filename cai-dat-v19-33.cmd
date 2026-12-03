@echo off
setlocal
cd /d "%~dp0"

if not exist "package.json" (
  echo ERROR: Hay copy file cai-dat-v19-33.cmd vao thu muc goc birthday-search (canh package.json).
  exit /b 1
)

if not exist "src\features\sales\components\SalesRanking.jsx" (
  echo ERROR: Sai thu muc du an PixelAlbum.
  exit /b 1
)

for %%F in (
  "src\features\dashboard-shared\DashboardHeader.css"
  "src\features\dashboard-shared\DashboardHeader.jsx"
  "src\features\sales\SalesDashboard.css"
  "src\features\sales\components\EmployeeSearch.jsx"
  "src\features\sales\components\SalesRanking.jsx"
) do (
  if exist "%%~F" copy /y "%%~F" "%%~F.bak-v19-33" >nul
)

echo Dang tai dung ban sua V19.33 tu GitHub...
git fetch origin fix/v19-33-mobile-employee-picker-header
if errorlevel 1 (
  echo ERROR: Git fetch that bai. Code tren may chua thay doi.
  exit /b 1
)

echo Dang cap nhat 5 file giao dien...
git restore --source=FETCH_HEAD -- src/features/dashboard-shared/DashboardHeader.css src/features/dashboard-shared/DashboardHeader.jsx src/features/sales/SalesDashboard.css src/features/sales/components/EmployeeSearch.jsx src/features/sales/components/SalesRanking.jsx
if errorlevel 1 (
  echo ERROR: Git restore that bai. Anh kiem tra lai ket qua Terminal.
  exit /b 1
)

echo Da cap nhat V19.33. Ban sao luu co duoi .bak-v19-33
echo Chay lenh: npm run dev
exit /b 0
