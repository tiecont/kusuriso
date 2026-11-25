# Kusuriso

Thư viện thông tin thuốc bằng tiếng Việt, dựng bằng Express/Pug SSR. Tra cứu theo tên thuốc, hoạt chất hoặc tên thương mại; nhóm thuốc được lọc riêng. Nội dung demo chưa được kiểm duyệt y khoa và không dùng để khuyến nghị điều trị.

## Chạy bằng Docker

Tạo `.env` từ `.env.example`, thay tất cả placeholder bằng credential riêng rồi chạy:

```sh
docker compose up --build -d
docker compose run --rm web npm run setup
docker compose restart web
```

Compose chỉ khởi động `web`, `postgres` và `minio`. Lệnh `setup` chạy migration và chuẩn bị bucket MinIO theo yêu cầu, không tự chạy khi khởi động. Lần đầu chưa có schema/bucket, `web` có thể khởi động lại cho đến khi setup xong; dùng `run --rm` để chạy setup trong container tạm ngay cả khi `web` chưa sẵn sàng. Có thể chạy riêng `npm run db:migrate` hoặc `npm run storage:setup` bằng cùng lệnh `docker compose run --rm web`.

Nếu cần dữ liệu demo, chạy `docker compose run --rm web npm run db:seed`. Mở `http://localhost:3000` và đăng nhập bằng tài khoản trong `.env`.

Không deploy public ở giai đoạn này. Compose dùng tên container `kusuriso-<service>` và publish trên `0.0.0.0` để truy cập qua mạng LAN; kiểm tra bind thực tế bằng `docker ps`. `compose.production.yaml` loại toàn bộ port publish khi merge với Compose local; production thực tế vẫn cần reverse proxy/TLS và URL storage riêng. `NODE_ENV=production` yêu cầu cookie secure, credential riêng và schema đã migrate. `.env.example` không chạy được trực tiếp.

PostgreSQL, MinIO và Kusuriso giữ dữ liệu riêng; PostgreSQL và MinIO dùng named volumes. MinIO Console ở `http://localhost:9001`. Compose dùng image MinIO được lưu trữ tại `bitnamilegacy`, chỉ dành cho môi trường học tập/phát triển; hãy thay image bằng bản MinIO đang được hỗ trợ trước khi triển khai thực tế.

## Hành vi trên thiết bị

Yêu thích, lịch sử đọc, chế độ lưới/danh sách, tab thư viện và vị trí cuộn của trang tra cứu được lưu bằng `localStorage`. Vị trí cuộn được phục hồi khi tải lại cùng URL hoặc quay lại trang bằng lịch sử trình duyệt. Dữ liệu này không gửi lên máy chủ và có thể xóa từ giao diện. JWT quản trị nằm trong cookie HttpOnly; nó không được lưu ở `localStorage`.

## Chạy ngoài Docker

Cần có PostgreSQL và MinIO. Sao chép `.env.example` thành `.env`, cập nhật endpoint/credentials phù hợp, rồi chạy:

```sh
npm install
npm run build
npm run setup
npm run dev
```

Chạy `npm run db:seed` nếu cần dữ liệu demo. Để chạy bản build, dùng `npm run start:prod` sau khi setup. Runtime chỉ kết nối và kiểm tra schema/bucket. Production không cho seed demo. `DATABASE_URL` được ưu tiên hoàn toàn so với các biến `PG*`.

## Cấu trúc mã nguồn

Mã TypeScript của ứng dụng nằm trong `src/`, tổ chức theo layer:

```text
src/
  app.ts          # Lắp ráp Express và middleware
  server.ts       # Khởi động server, kiểm tra dependency, shutdown
  config/         # Đọc và kiểm tra cấu hình
  routes/         # Khai báo URL và chuỗi middleware/controller
  controllers/    # Nhận request, render Pug hoặc trả JSON/redirect
  services/       # Nghiệp vụ, auth và xử lý vòng đời ảnh
  repositories/   # Truy vấn PostgreSQL
  models/         # Kiểu dữ liệu thuốc, input và API response
  validators/     # Kiểm tra dữ liệu thuốc
  mappers/        # Chuyển dữ liệu form/model/API
  middlewares/    # Session, origin, upload, rate limit, log và lỗi
  helpers/        # Hàm hỗ trợ dùng chung và xử lý ảnh
  database/       # Connection pool, migration và seed
  scripts/        # Lệnh chạy tay cho database/storage
  views/          # Template Pug
  public/         # CSS, JavaScript trình duyệt và ảnh
```

Luồng request: `routes → controllers → services → repositories`. Service storage giao tiếp với MinIO. Controller web và API dùng chung service; service không phụ thuộc Express. `tests/`, tài liệu và cấu hình công cụ nằm ở thư mục gốc. Build biên dịch TypeScript và sao chép `views/`, `public/` vào `dist/`, giữ nguyên entrypoint `dist/server.js` và các script `dist/scripts/*.js` cho Docker. Đường dẫn template/static dựa theo vị trí `app`, dùng được cả khi chạy dev trong `src/` và chạy bản build trong `dist/`.

## Kiểm tra

`npm run typecheck`, `npm test`, `npm run build`, `npm run audit` chạy không cần service. `npm run test:integration` cần PostgreSQL test theo các biến `PG*` (mặc định local port 5434). `npm run test:e2e` cần ứng dụng ở `127.0.0.1:3000`, dữ liệu demo và `E2E_ADMIN_USER` / `E2E_ADMIN_PASSWORD`.

CI chạy quality, integration và Playwright smoke trên PR. Sau khi workflow xanh trên GitHub, bật branch protection cho `main`: bắt buộc PR, ba job CI, branch cập nhật, chặn force push và xóa branch.

## Đường dẫn

- `GET /` tìm kiếm, lọc, yêu thích và lịch sử đọc
- `GET /thuoc/:slug` trang thông tin thuốc
- `GET /api/v1/medicines?q=...&category=...&limit=30&offset=0` API tra cứu có phân trang
- `GET /api/medicines/:slug` API chi tiết JSON
- `GET /api/medicines/by-slug?slugs=...` tải các mục đã lưu
- `/admin/login` đăng nhập quản trị bằng JWT
- `/admin` quản lý danh sách thuốc
- `GET /healthz` kiểm tra trạng thái ứng dụng
- `GET /readyz` kiểm tra PostgreSQL và schema

Các đường `/api/medicines` cũ tiếp tục hoạt động tạm thời. Nội dung y khoa cần được kiểm duyệt trước khi xuất bản thực tế. Schema kiểm duyệt được phác thảo ở [docs/content-workflow.md](docs/content-workflow.md); không nhập thêm nhiều thuốc theo schema hiện tại.
