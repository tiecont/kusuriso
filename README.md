# Kusuriso

Thư viện thông tin thuốc bằng tiếng Việt, dựng bằng Express/Pug SSR, PostgreSQL và MinIO/S3. Tra cứu theo tên thuốc, hoạt chất hoặc tên thương mại (hỗ trợ tìm kiếm tiếng Việt không dấu); nhóm thuốc được lọc riêng. Nội dung demo chưa được kiểm duyệt y khoa và không dùng để khuyến nghị điều trị.

Xem thêm:

- [Tài liệu vận hành & triển khai Production](docs/runbooks/deployment.md)
- [Lịch sử phát hành (CHANGELOG)](CHANGELOG.md)
- [Quy trình kiểm duyệt nội dung y khoa](docs/content-workflow.md)

## Chạy bằng Docker

Tạo `.env` từ `.env.example`, thay tất cả placeholder bằng credential riêng rồi chạy:

```sh
docker compose up --build -d
docker compose run --rm web npm run setup
docker compose restart web
```

Compose khởi động `web`, `postgres` và `minio`. Lệnh `npm run setup` chạy `npm run db:migrate` và `npm run storage:setup` theo yêu cầu (không tự chạy khi khởi động container). Lần đầu chưa có schema/bucket, `web` có thể khởi động lại cho đến khi setup xong; dùng `run --rm` để chạy setup trong container tạm ngay cả khi `web` chưa sẵn sàng. Có thể chạy riêng `npm run db:migrate` hoặc `npm run storage:setup` bằng cùng lệnh `docker compose run --rm web`.

Nếu cần dữ liệu demo trong môi trường phát triển, chạy `docker compose run --rm web npm run db:seed`. Mở `http://localhost:3000` và đăng nhập tại `/admin/login` bằng tài khoản trong `.env`.

> [!WARNING]
> Không deploy public khi nội dung y khoa chưa được kiểm duyệt theo [docs/content-workflow.md](docs/content-workflow.md). `compose.yaml` bind port trên `0.0.0.0` và dùng image `bitnamilegacy/minio` chỉ dành cho học tập/phát triển. Khi triển khai thực tế, hãy merge với `compose.production.yaml`, đặt ứng dụng sau reverse proxy có TLS, dùng MinIO/S3 được hỗ trợ, thiết lập `NODE_ENV=production`, `COOKIE_SECURE=true`, `ADMIN_PASSWORD_HASH` (tạo bằng `npm run auth:hash-password`), và tham khảo đầy đủ [docs/runbooks/deployment.md](docs/runbooks/deployment.md). `.env.example` không chạy được trực tiếp.

PostgreSQL, MinIO và Kusuriso giữ dữ liệu riêng; PostgreSQL và MinIO dùng named volumes. MinIO Console ở `http://localhost:9001`.

## Hành vi trên thiết bị

Yêu thích, lịch sử đọc, chế độ lưới/danh sách, tab thư viện và vị trí cuộn của trang tra cứu được lưu bằng `localStorage`. Vị trí cuộn được phục hồi khi tải lại cùng URL hoặc quay lại trang bằng lịch sử trình duyệt. Dữ liệu này không gửi lên máy chủ và có thể xóa từ giao diện. JWT quản trị nằm trong cookie `HttpOnly` (`SameSite=Strict`), không lưu ở `localStorage`.

## Chạy ngoài Docker

Cần có PostgreSQL (với extension `unaccent` và `pg_trgm`) và MinIO/S3. Sao chép `.env.example` thành `.env`, cập nhật `DATABASE_URL` (hoặc `PG*`) và `MINIO_*` phù hợp, rồi chạy:

```sh
npm ci
npm run build
npm run setup
npm run dev
```

Chạy `npm run db:seed` nếu cần dữ liệu demo (bị chặn khi `NODE_ENV=production`). Để chạy bản build production, dùng `npm run start:prod` sau khi migrate và setup storage. `DATABASE_URL` được ưu tiên hoàn toàn so với các biến `PG*`.

Để tạo hash mật khẩu quản trị cho `ADMIN_PASSWORD_HASH`:

```sh
npm run build
printf '%s' 'your-strong-admin-password' | npm run auth:hash-password
```

## Cấu trúc mã nguồn

Mã TypeScript của ứng dụng nằm trong `src/`, tổ chức theo layer:

```text
src/
  app.ts          # Lắp ráp Express và middleware
  server.ts       # Khởi động server, kiểm tra dependency/schema, graceful shutdown
  config/         # Đọc và kiểm tra cấu hình (Zod)
  routes/         # Khai báo URL và chuỗi middleware/controller
  controllers/    # Nhận request, render Pug hoặc trả JSON/redirect
  services/       # Nghiệp vụ, auth và xử lý vòng đời ảnh
  repositories/   # Truy vấn PostgreSQL
  models/         # Kiểu dữ liệu thuốc, input và API response
  validators/     # Kiểm tra dữ liệu thuốc
  mappers/        # Chuyển dữ liệu form/model/API
  middlewares/    # Session, CSRF, origin, upload, rate limit, security headers, log và lỗi
  helpers/        # Hàm hỗ trợ dùng chung, password scrypt và xử lý ảnh Sharp
  database/       # Connection pool, SQL migration runner và demo seed
  scripts/        # CLI scripts: db.ts, storage.ts, hash-password.ts
  views/          # Template Pug
  public/         # CSS, JavaScript trình duyệt và ảnh
```

Luồng request: `routes → controllers → services → repositories`. Service storage giao tiếp với MinIO/S3. Build biên dịch TypeScript và sao chép `views/`, `public/`, `database/migrations/` và `database/seeds/` vào `dist/`, giữ nguyên entrypoint `dist/server.js` và các script `dist/scripts/*.js` cho Docker.

## Kiểm tra & Scripts

Các lệnh kiểm định không cần service ngoài:

- `bash scripts/verify-repo-hygiene.sh` — kiểm tra zero-clutter (không track `node_modules/`, `dist/`, `.env`, file > 5 MB)
- `npm run format:check` — kiểm tra định dạng Prettier
- `npm run lint` — kiểm tra ESLint
- `npm run typecheck` — kiểm tra TypeScript (`tsc --noEmit`)
- `npm test` — chạy unit tests (`vitest run tests/unit`)
- `npm run build` — build production vào `dist/`
- `npm run audit` — kiểm tra lỗ hổng npm (`npm audit --audit-level=high`)

Các lệnh cần database/runtime:

- `npm run db:migrate` / `npm run db:seed` / `npm run storage:setup` / `npm run setup` — quản trị schema và bucket (cần `npm run build` trước)
- `npm run auth:hash-password` — tạo hash `scrypt` cho `ADMIN_PASSWORD_HASH`
- `npm run test:integration` — chạy integration tests (`vitest run tests/integration`), cần PostgreSQL test theo biến `PG*` (mặc định local port `5434`)
- `npm run test:e2e` — chạy Playwright smoke tests (`tests/e2e/admin.spec.ts`), cần ứng dụng ở `127.0.0.1:3000`, dữ liệu demo và `E2E_ADMIN_USER` / `E2E_ADMIN_PASSWORD`

CI trên `.github/workflows/ci.yml` chạy bốn job (`quality`, `docker`, `integration`, `e2e`) trên PR và push vào `main`. Sau khi workflow xanh trên GitHub, bật branch protection cho `main`: bắt buộc PR, các job CI bắt buộc, branch cập nhật, chặn force push và xóa branch.

## Đường dẫn

- `GET /` — tìm kiếm, lọc nhóm thuốc, yêu thích và lịch sử đọc
- `GET /thuoc/:slug` — trang thông tin chi tiết thuốc
- `GET /api/v1/medicines?q=...&category=...&limit=30&offset=0` — API tra cứu có phân trang (camelCase)
- `GET /api/v1/medicines/:slug` — API chi tiết JSON
- `GET /api/v1/medicines/by-slug?slugs=...` — tải danh sách mục đã lưu (tối đa 50 slug)
- `GET /api/medicines*` — đường dẫn tương thích ngược tạm thời (snake_case)
- `/admin/login` — đăng nhập quản trị bằng JWT (`HttpOnly` cookie) và CSRF token
- `/admin` — quản lý danh sách thuốc (CRUD + upload ảnh)
- `GET /health/live` (alias `GET /healthz`) — liveness probe (`200 { status: "ok" }`)
- `GET /health/ready` (alias `GET /readyz`) — readiness probe kiểm tra PostgreSQL và MinIO/S3 (`200` hoặc `503`)
