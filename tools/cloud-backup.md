# 手动加密备份（方案 B）

仅供分阶段批准后使用。代码推送、配置、触发、迁移是分开的操作。不要与迁移或部署并行。GitHub 托管虚机及其上运行的代码能接触连接凭据和明文；先审核 main 提交、限制写权限并保护分支。密文不是签名，必须信任运行来源。不要在公开日志中打印 URI 或开启调试。

## 本机准备（只执行一次）

确认 E 盘私人、加密、不自动同步，已保留从 Supabase 下载的原始 CA。PowerShell 在项目根目录运行。用全新目录，切勿覆盖旧密钥。在 OpenSSL 本机提示输入强口令，离线分开保管口令和加密私钥；丢失不能解密。私钥和口令均不得发给 GitHub 或聊天。

```powershell
$env:Path = "E:\Git\Git\usr\bin;$env:Path"
$root = 'E:\Antemundane-Backups'
$keys = "$root\recipient-v1"
New-Item -ItemType Directory -Path $keys -ErrorAction Stop
openssl req -new -x509 -newkey rsa:3072 -days 1095 -subj /CN=Backup -keyout "$keys\private.pem" -out "$keys\public.crt"
openssl x509 -in "$keys\public.crt" -noout -fingerprint -sha256
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$root\prod-ca-2021.crt"))
```

先用非敏感样本验证该密钥能解密。只上传 public.crt 的完整 PEM 文本和最后一行 CA 编码。证书轮换要保留旧私钥。

## GitHub（另行确认）

- Settings → Environments → production-backup：仅 main，配置人工审核人并禁止自审（若套餐不支持需先评估风险）。环境变量 BACKUP_RECIPIENT_PEM、SUPABASE_CA_BASE64 分别填上述两个公开值。绝不要放 private.pem。确认环境审核页的指纹与本地一致。
- 在 production-backup → Environment secrets 添加 SUPABASE_BACKUP_PASSWORD，仅填本项目当前数据库原始密码，不要 URL 编码、拼接 URI、添加引号或换行。不要在其他层级创建同名 Secret。缺失或为空时备份停止，不回退到迁移用的 SUPABASE_DB_URL。连接固定为本项目东京 Session Pooler 5432、postgres.<项目标识>、库 postgres，强制 verify-full。数据库密码轮换时需同步维护各使用方。
- 在审核后的默认分支上 Actions → Encrypted Supabase backup → Run workflow，选择 main，填 BACKUP 和本地 SHA256 指纹（去掉标签和冒号，64 位十六进制）。失败要新建运行，不用 Re-run。确认 Ubuntu 镜像具备 PostgreSQL 18 客户端或已配置对应 apt 源；不可用会停止。导出警告、缺表、归档或加密失败均不上传。
- 一天内下载指定运行的 database-运行编号 压缩包，取出唯一的 database.cms 到 E 盘新目录。记录这次运行输出的 Encrypted file SHA256（不是 ZIP 摘要）。核对运行 ID、提交和指纹，勿解密来源不明的产物。

## 离线复检（沿用上述 PowerShell 变量）

```powershell
$pg = "$env:LOCALAPPDATA\Antemundane-PG18\pgsql\bin"
python -B tools/cloud_backup.py decrypt "$root\下载目录\database.cms" "$keys\private.pem" '替换为密文SHA256' --bin $pg
python -B tools/db_backup.py --bin $pg verify '替换为输出的UTC目录'
```

CMS 使用 AES-256-GCM、RSA-OAEP。仅备份单次数据库逻辑归档，不含 Storage 文件、集群角色、平台设置。解密后生成明文归档、结构与摘要；UTC 为本地处理时间。失败的 .partial 也可能含明文，不可使用。保留原密文和运行摘要。正式迁移前须在兼容的隔离空库实际恢复，核对行数、关系、权限与应用读取，另行批准迁移。

本机回归：上述 PATH、Python 3.14、PyYAML、原始 CA 及完整 PostgreSQL 18 工具可用时，运行 `python -B tools/test_cloud_backup.py -v`。测试只在 127.0.0.1 启动临时虚构数据库，不验证线上权限或网络。
