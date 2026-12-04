# KZ-Messtie – Hướng dẫn tích hợp

KZ-Messtie là service trung gian giữa Zalo (tài khoản cá nhân, qua `zca-js`) và các hệ thống của bạn (gọi là **client**). Tin đến được **điều phối** tới client theo quy tắc; client gửi tin ra Zalo trong **phạm vi** được cấp. Mọi nội dung trao đổi được **mã hóa AES-256-GCM**.

```
             ┌──────────── KZ-Messtie ─────────────┐
Zalo ──tin──►│ quy tắc điều phối ──► hàng chờ giao │──webhook / websocket──► Client A, B, ...
     ◄──tin──│ send guard ◄── kiểm tra phạm vi     │◄──/api/send / websocket── Client
             └─────────────────────────────────────┘
```

> Dùng API không chính thức có thể khiến tài khoản Zalo bị khóa. Hãy gửi có kiểm soát.

**Mục lục**
1. [Quy trình tích hợp](#1-quy-trình-tích-hợp)
2. [Lấy access token](#2-lấy-access-token)
3. [Mã hóa phong bì AES-256-GCM](#3-mã-hóa-phong-bì-aes-256-gcm)
4. [Sự kiện client nhận](#4-sự-kiện-client-nhận)
5. [Nhận qua Webhook](#5-nhận-qua-webhook)
6. [Nhận và gửi qua WebSocket](#6-nhận-và-gửi-qua-websocket)
7. [Gửi tin qua REST](#7-gửi-tin-qua-rest) – gồm [gửi 1-1 qua số điện thoại](#72-gửi-tin-1-1-trực-tiếp-qua-số-điện-thoại)
8. [Phạm vi nhận / gửi và quy tắc điều phối](#8-phạm-vi-nhận--gửi-và-quy-tắc-điều-phối)
9. [Chống spam](#9-chống-spam)
10. [Mã lỗi](#10-mã-lỗi)
11. [Code mẫu mã hóa (Node.js, Python, C#)](#11-code-mẫu-mã-hóa)
12. [Checklist trước khi chạy thật](#12-checklist-trước-khi-chạy-thật)
13. [Vận hành KZ-Messtie](#13-vận-hành-kz-messtie)

---

## 1. Quy trình tích hợp

1. **Quản trị KZ-Messtie** tạo client trên webapp (tab **Clients**): đặt tên, chọn kênh nhận (**Webhook** hoặc **WebSocket**, chỉ một), nhập URL webhook nếu chọn webhook. Hệ thống trả về **một lần duy nhất**:
   - `client_id` – định danh công khai, vd `kzm_9f7d315ee49b17e1`
   - `client_secret` – để lấy token, vd `kzm_sk_...`
   - `encryption_key` – khóa AES-256 (32 byte, base64) và `kid` của nó (vd `k1`)
2. Quản trị tạo **quy tắc điều phối** cho client (tab **Điều phối**): nhóm nào / tin 1-1 nào client được nhận, được gửi.
3. Đội dev của client:
   - lấy token (mục 2),
   - cài mã hóa phong bì (mục 3, 11) và kiểm tra bằng **test vector** (mục 3.6),
   - nhận sự kiện qua webhook (mục 5) hoặc WebSocket (mục 6),
   - gửi tin qua `/api/send` (mục 7) hoặc WebSocket; nhắn chủ động tới số điện thoại xem mục 7.2.

Lưu `client_secret` và `encryption_key` như mật khẩu (biến môi trường / secret manager), không commit vào mã nguồn.

**Bruno**: mở thư mục `bruno/KZ-Messtie-Client` (Open Collection) hoặc giải nén `bruno/KZ-Messtie-Client.zip`, chọn environment **Local**, điền `baseUrl`, `clientId`, `kid` và các biến bí mật `clientSecret`, `encKey`. Collection tự lấy token, tự mã hóa body, response được giải mã và hiển thị dạng plaintext.

**Postman**: import `postman/KZ-Messtie-Client.postman_collection.json`, điền biến `baseUrl`, `clientId`, `clientSecret`, `encKey`, `kid`. Collection tự lấy token, tự mã hóa body và giải mã response (xem plaintext trong Postman Console), có công cụ kiểm tra test vector, giải mã phong bì nhận được và mô phỏng KZ-Messtie gọi webhook của bạn.

---

## 2. Lấy access token

`POST /oauth/token` – chuẩn OAuth2 client credentials (RFC 6749 §4.4). **Endpoint này không dùng phong bì mã hóa.** Gửi dạng form hoặc JSON; `client_id`/`client_secret` đặt trong body hoặc Basic Auth.

```bash
curl -X POST https://<host>/oauth/token \
  -d grant_type=client_credentials -d client_id=$KZM_CLIENT_ID -d client_secret=$KZM_CLIENT_SECRET
```

```json
{ "access_token": "kzm_at_...", "token_type": "Bearer", "expires_in": 3600 }
```

| Mã | Body | Ý nghĩa |
|---|---|---|
| 200 | như trên | Thành công |
| 400 | `{"error":"unsupported_grant_type"}` | `grant_type` khác `client_credentials` |
| 401 | `{"error":"invalid_client"}` | Sai client_id/secret hoặc client bị khóa |
| 429 | `{"error":"slow_down"}` | Sai quá 10 lần / 15 phút, tạm chặn |

- Cache token, dùng lại đến gần hết `expires_in`. Gặp `401` khi gọi API thì lấy token mới rồi gọi lại **một lần**.
- Token gửi qua header `Authorization: Bearer <access_token>` (REST) hoặc frame `auth` (WebSocket). Token **không** mã hóa trong phong bì.

---

## 3. Mã hóa phong bì AES-256-GCM

Khi client bật mã hóa (mặc định), **mọi body** giữa client và KZ-Messtie (trừ `/oauth/token`) là một **phong bì**:

```json
{ "v": 1, "kid": "k1", "ts": 1767225600000, "iv": "oKGio6Slpqeoqaqr", "data": "nToIRTeu...o=" }
```

| Trường | Ý nghĩa |
|---|---|
| `v` | Phiên bản, luôn `1` |
| `kid` | Mã khóa dùng để mã hóa (`k1`, `k2`, ...) |
| `ts` | Thời điểm tạo phong bì, mili-giây epoch (UTC) |
| `iv` | Nonce 12 byte ngẫu nhiên, base64. **Mỗi phong bì một iv mới** |
| `data` | base64 của `ciphertext ‖ tag` (tag 16 byte nằm **cuối**) |

Nội dung trước khi mã hóa (plaintext) là chuỗi **JSON UTF-8**.

### 3.1. AAD (dữ liệu xác thực kèm)

AES-GCM xác thực thêm chuỗi AAD (không mã hóa, không gửi đi; hai bên tự ghép):

```
AAD = "1|" + client_id + "|" + ts + "|" + context
```

`ts` là số nguyên viết thập phân, giống hệt trường `ts`. `context` tùy chiều:

| Chiều | context |
|---|---|
| Client gọi REST (request) | `METHOD /path` – vd `POST /api/send` (không gồm query string) |
| KZ-Messtie trả REST (response) | `METHOD /path\|res\|<iv của request>` – vd `POST /api/send\|res\|oKGio6Slpqeoqaqr`. Request GET không có body → dùng `-`: `GET /api/groups\|res\|-` |
| KZ-Messtie gọi webhook (request) | `POST webhook` |
| Client trả webhook (response) | `POST webhook\|res\|<iv của webhook request>` |
| WebSocket server → client | `WS s2c` |
| WebSocket client → server | `WS c2s` |

Nhờ AAD, một phong bì không thể bị chép sang endpoint/chiều khác, và response gắn chặt với request của nó.

### 3.2. Kiểm tra phía KZ-Messtie (với phong bì client gửi lên)
- `|now − ts| ≤ 5 phút` → đồng bộ giờ máy chủ bằng NTP.
- Mỗi `iv` chỉ dùng được **một lần** (chống gửi lại); dùng lại → `400 bad_envelope`.
- `kid` phải là khóa còn hiệu lực của client.

Lỗi phong bì luôn trả **không mã hóa** để dễ gỡ lỗi:
```json
{ "ok": false, "error": "ts lệch quá 5 phút so với server", "code": "bad_envelope" }
```

Phía client **nên** kiểm tra tương tự với phong bì nhận được (lệch `ts`, `iv` trùng) – bắt buộc với webhook vì URL webhook là public.

### 3.3. Response được mã hóa
Response REST của client bật mã hóa (kể cả lỗi nghiệp vụ 4xx, trừ `401` và `bad_envelope`) có header `X-KZM-Encrypted: 1` và body là phong bì. Mã HTTP vẫn giữ nguyên (202, 403, ...).

### 3.4. Đổi khóa (`kid`)
Quản trị bấm **Khóa mã hóa mới** → khóa mới (`k2`) hiển thị một lần. Khóa cũ còn hiệu lực **24 giờ**:
- Response REST dùng đúng `kid` của request. GET không có body: gửi header `X-KZM-Kid: k1` để chọn khóa, không gửi thì dùng khóa client dùng gần nhất.
- Tin KZ-Messtie chủ động gửi (webhook, WebSocket) dùng **khóa client dùng gần nhất**, tới khi client bắt đầu gửi bằng khóa mới hoặc khóa cũ hết hạn.
- **Khuyến nghị**: client giữ một *keyring* `{kid → key}` và chọn khóa giải mã theo `kid` trong phong bì. Quy trình đổi khóa: thêm `k2` vào keyring → chuyển sang mã hóa bằng `k2` → sau 24h xóa `k1`.

### 3.5. Tắt mã hóa (chỉ để thử nghiệm)
Quản trị có thể tắt mã hóa cho client; khi đó body là JSON thường và header `X-KZM-Encrypted: 0`. Không dùng chế độ này khi chạy thật.

### 3.6. Test vector
Dùng để kiểm tra code mã hóa của bạn cho ra **đúng từng byte**:

| | |
|---|---|
| key (base64) | `AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=` (byte 0x00…0x1f) |
| client_id | `kzm_0123456789abcdef` |
| ts | `1767225600000` |
| context | `POST /api/send` |
| AAD | `1\|kzm_0123456789abcdef\|1767225600000\|POST /api/send` |
| iv (base64) | `oKGio6Slpqeoqaqr` (byte 0xa0…0xab) |
| plaintext | `{"threadId":"1234567890123456789","type":"user","text":"Xin chào"}` |
| data (kết quả) | `nToIRTeuY9srAaXpJUvy7USZbyeqjnJdrj0Ss0mcTTjwWmWL1lI2H2W+cbtsCKHVZW8jMBbyIFwZN2V+xxhGENue+MpFoKe5080SN81Tj55X03o=` |

Mã hóa plaintext với key/iv/AAD trên phải ra đúng `data`; giải mã `data` phải ra đúng plaintext.

---

## 4. Sự kiện client nhận

Sau khi giải mã, mỗi sự kiện có dạng:

```json
{ "id": 1234, "event": "message", "createdAt": 1767225600000, "data": { ... } }
```

`id` là mã sự kiện, **duy nhất** – dùng để chống xử lý trùng (giao tin là *at-least-once*: có thể nhận lại cùng `id`).

### `event = "message"` – tin nhắn đến

```json
{
  "msgId": "7123456789012",
  "accountId": 1,
  "threadId": "1234567890123456789",
  "type": "group",
  "groupName": "KZTEK Hỗ trợ",
  "senderId": "9876543210987654321",
  "senderName": "Nguyễn Văn A",
  "text": "@Bot kiểm tra đơn 123",
  "mentioned": true,
  "ts": 1767225600000,
  "ruleId": 7
}
```

| Trường | Ý nghĩa |
|---|---|
| `threadId` | ID hội thoại: ID nhóm (tin nhóm) hoặc ID người gửi (tin 1-1). Dùng lại khi trả lời |
| `type` | `group` hoặc `user` (1-1) |
| `groupName` | Tên nhóm, `null` với tin 1-1 |
| `senderId`, `senderName` | Người gửi |
| `mentioned` | Bot được tag trực tiếp (`@All` không tính) |
| `msgId` | ID tin trên Zalo |
| `ruleId` | Quy tắc điều phối đã khớp |
| `accountId` | Tài khoản Zalo (hiện luôn `1`, dành cho nhiều tài khoản sau này) |

Phase hiện tại chỉ chuyển **tin văn bản**; ảnh, file, sticker sẽ bổ sung sau.

### `event = "delivery"` – kết quả tin client đã gửi

```json
{ "id": 456, "threadId": "1234567890123456789", "type": "user", "status": "sent", "error": null, "at": 1767225610000 }
```

`id` là mã tin trong hàng đợi (trùng với `id` trả về khi gửi). `status`: `sent` hoặc `failed` (kèm `error`). Tin có thể nằm chờ trong hàng đợi một lúc do send guard (giới hạn tốc độ) trước khi có sự kiện này.

### Thời gian lưu
- Sự kiện chưa giao được được giữ và thử lại trong **7 ngày**, sau đó hết hạn (`expired`).
- Lịch sử tin đến và trạng thái giao giữ **30 ngày** (xem trên webapp, tab **Lịch sử**; quản trị có thể bấm giao lại).

---

## 5. Nhận qua Webhook

KZ-Messtie gửi `POST <webhookUrl>`, timeout 10 giây.

**Headers**
```
Content-Type: application/json
X-KZM-Client-Id: kzm_9f7d315ee49b17e1
X-KZM-Delivery-Id: 1234          # = id sự kiện
X-KZM-Event: message             # message | delivery
X-KZM-Encrypted: 1
```

**Body**: phong bì (context `POST webhook`) chứa sự kiện ở mục 4.

**Phản hồi**
- `2xx` → coi như đã giao. Body có thể rỗng.
- Muốn **trả lời ngay** tin `message`: trả `200` với body là phong bì (context `POST webhook|res|<iv của request>`) chứa `{"reply": "nội dung"}`. Nội dung được gửi vào đúng `threadId` của tin, qua các bước kiểm tra phạm vi gửi như `/api/send`. Reply không mã hóa khi client bật mã hóa sẽ bị bỏ qua.
- Khác `2xx` hoặc timeout → **thử lại** sau 10s, 30s, 1 phút, 5 phút, 15 phút, 30 phút, rồi mỗi giờ, tới khi hết 7 ngày.

**Thứ tự**: sự kiện của một client được giao **tuần tự, đúng thứ tự**. Một sự kiện lỗi sẽ chặn các sự kiện sau cho tới khi thành công, nên webhook cần luôn trả `2xx` cho sự kiện đã nhận (kể cả khi nghiệp vụ của bạn lỗi – hãy tự xếp hàng xử lý lại).

**Khuyến nghị**
- Trả `200` nhanh (dưới 10 giây); việc nặng xử lý bất đồng bộ rồi gửi kết quả qua `/api/send`.
- Chống trùng theo `id` (hoặc `X-KZM-Delivery-Id`).
- Giải mã thất bại → trả `400` (KZ-Messtie sẽ thử lại, quản trị thấy lỗi trên webapp).

Ví dụ (Express, dùng hàm `openEnvelope`/`sealEnvelope` ở mục 11):

```js
app.post("/zalo-webhook", express.json(), async (req, res) => {
  let ev;
  try {
    ev = openEnvelope(KEYRING, CLIENT_ID, "POST webhook", req.body);
  } catch {
    return res.sendStatus(400);
  }
  if (await alreadyProcessed(ev.id)) return res.sendStatus(200);
  await saveAndQueue(ev);                     // xử lý bất đồng bộ
  if (ev.event === "message" && ev.data.text === "ping") {
    return res.json(sealEnvelope(KEYRING.current, CLIENT_ID, `POST webhook|res|${req.body.iv}`, { reply: "pong" }));
  }
  res.sendStatus(200);
});
```

> KZ-Messtie chạy trong Docker và webhook ở máy host: dùng `http://host.docker.internal:<port>/...` (Linux cần `extra_hosts: ["host.docker.internal:host-gateway"]` trong compose).

---

## 6. Nhận và gửi qua WebSocket

URL: `wss://<host>/ws` (hoặc `ws://` trong mạng nội bộ). Mỗi frame là một chuỗi JSON.

### 6.1. Xác thực
Frame **đầu tiên**, trong 10 giây, **không mã hóa**:
```json
{ "type": "auth", "token": "kzm_at_..." }
```
Server trả `{"type":"ready","clientId":"kzm_...","encryption":true}`. **Từ frame này trở đi**, mọi frame (cả hai chiều) là phong bì: server → client context `WS s2c`, client → server context `WS c2s`.

Sau khi `ready`, server tự đẩy các sự kiện đang chờ (kể cả những sự kiện tích lại khi client offline, tối đa 7 ngày).

### 6.2. Frame (sau khi giải mã)

| Chiều | Frame | Ý nghĩa |
|---|---|---|
| S → C | `{"type":"event","id":1234,"event":"message","createdAt":...,"data":{...}}` | Sự kiện (mục 4) |
| C → S | `{"type":"ack","id":1234}` | Xác nhận đã nhận. **Bắt buộc** trong 30 giây, nếu không sự kiện được gửi lại |
| C → S | `{"type":"send","reqId":"r1","message":{"threadId":"...","type":"group","text":"..."}}` | Gửi tin (như `/api/send`). Gửi qua số điện thoại: thay `threadId` bằng `"phone"` (mục 7.2) |
| S → C | `{"type":"send_result","reqId":"r1","ok":true,"id":456,"threadId":"..."}` | Kết quả nhận vào hàng đợi (gửi qua `phone` có thêm `recipientName`); lỗi: `{"ok":false,"error":"..."}` |
| C → S | `{"type":"ping"}` | Kiểm tra kết nối → `{"type":"pong"}` |
| S → C | `{"type":"error","error":"..."}` | Frame không hợp lệ (vd giải mã lỗi) |

Server cũng gửi WebSocket ping mỗi 30 giây; thư viện WebSocket chuẩn tự trả pong.

### 6.3. Nhiều kết nối
Một client có thể mở nhiều kết nối (nhiều instance). Mỗi sự kiện chỉ giao cho **một** kết nối (xoay vòng); không ack trong 30 giây → giao lại, có thể qua kết nối khác. Luôn chống trùng theo `id`. Mỗi client tối đa 100 sự kiện chưa ack cùng lúc.

### 6.4. Mã đóng kết nối

| Code | Lý do | Xử lý |
|---|---|---|
| 4001 | Chưa xác thực / token sai, hết hạn | Lấy token mới rồi kết nối lại |
| 4002 | Cấu hình mã hóa thay đổi | Kết nối lại |
| 4003 | Client bị khóa / xóa / đổi sang kênh webhook | Liên hệ quản trị |
| 1006 … | Mất mạng | Kết nối lại với backoff (1s, 2s, 4s, … tối đa 60s) |

Kết nối đã xác thực vẫn giữ khi token hết hạn; chỉ cần token mới khi kết nối lại.

---

## 7. Gửi tin qua REST

### 7.1. Gửi theo `threadId`

`POST /api/send` – header `Authorization: Bearer <token>`, body là phong bì (context `POST /api/send`) chứa:

```json
{ "threadId": "1234567890123456789", "type": "user", "text": "Nội dung" }
```

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `threadId` | Có (hoặc `phone`, mục 7.2) | ID nhóm hoặc ID người nhận |
| `type` | Không | `user` (mặc định) hoặc `group` |
| `text` | Có | Tối đa 10.000 ký tự |

Response (phong bì, context `POST /api/send|res|<iv request>`):

| Mã | Body đã giải mã | Ý nghĩa |
|---|---|---|
| 202 | `{"ok":true,"queued":true,"id":456,"threadId":"...","type":"user"}` | Đã nhận vào hàng đợi; kết quả cuối đến qua sự kiện `delivery` |
| 400 | `{"ok":false,"error":"..."}` | Thiếu trường / phong bì lỗi (`code: bad_envelope`, không mã hóa) |
| 401 | `{"ok":false,"error":"..."}` (không mã hóa) | Token sai/hết hạn → lấy token mới |
| 403 | `{"ok":false,"error":"..."}` | Ngoài phạm vi gửi, hoặc client vừa bị khóa do spam |
| 503 | `{"ok":false,"error":"Bot chưa kết nối Zalo"}` | Thử lại sau |

### 7.2. Gửi tin 1-1 trực tiếp qua số điện thoại

Dùng khi cần **chủ động nhắn cho một người chưa từng nhắn tới** (thông báo đơn hàng, nhắc lịch hẹn, ...) mà chỉ biết số điện thoại. KZ-Messtie tra số điện thoại ra tài khoản Zalo rồi gửi như tin 1-1 bình thường.

#### Điều kiện

| # | Điều kiện | Không đạt |
|---|---|---|
| 1 | Quản trị KZ-Messtie đã bật quyền **Cho phép gửi tin 1-1 qua số điện thoại** cho client (tab **Clients → Sửa**). Quyền này **mặc định tắt** | `403` |
| 2 | Người nhận có tài khoản Zalo và bật **Cho phép tìm kiếm bằng số điện thoại** trong cài đặt quyền riêng tư Zalo | `404` |
| 3 | Bot đang kết nối Zalo (`GET /api/status` → `connected`) | `503` |

Không cần quy tắc điều phối "Tin 1-1" để dùng tính năng này.

#### Định dạng số điện thoại

Chỉ hỗ trợ **số Việt Nam**. Chấp nhận các dạng sau (khoảng trắng, `.`, `-`, `( )` được bỏ qua):

| Nhập | Chuẩn hóa thành |
|---|---|
| `0912345678` | `84912345678` |
| `84912345678` | `84912345678` |
| `+84 912 345 678` | `84912345678` |
| `0912-345-678` | `84912345678` |

Sau chuẩn hóa phải có dạng `84` + 9–10 chữ số (chữ số đầu khác `0`), nếu không → `400`. Nên kiểm tra định dạng ở phía bạn trước khi gọi (xem *Chống spam* bên dưới).

#### Gửi tin

`POST /api/send` – thay `threadId` bằng `phone`:

```json
{ "phone": "0912345678", "text": "Đơn hàng #123 của anh/chị đã được giao." }
```

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `phone` | Có | Số điện thoại người nhận. **Không** truyền kèm `threadId` |
| `text` | Có | Tối đa 10.000 ký tự |
| `type` | Không | Bỏ qua hoặc `user`. Truyền `group` → `400` |

Response `202` (phong bì, context `POST /api/send|res|<iv request>`):

```json
{ "ok": true, "queued": true, "id": 456, "threadId": "1234567890123456789", "type": "user", "recipientName": "Nguyễn Văn A" }
```

| Trường | Ý nghĩa |
|---|---|
| `id` | Mã tin trong hàng đợi. Kết quả gửi thật (`sent` / `failed`) đến sau qua sự kiện `delivery` có cùng `id` (mục 4) |
| `threadId` | **uid Zalo của người nhận.** Lưu lại cặp `phone → threadId` để những lần sau gửi thẳng bằng `threadId` (mục 7.1, `type: "user"`), không phải tra số lại |
| `recipientName` | Tên Zalo của người nhận, có thể `null`. Dùng để đối chiếu đúng người |

Client có quyền gửi qua số điện thoại thì cũng được gửi 1-1 bằng `threadId` tới **bất kỳ** uid nào, không bị giới hạn "người đã nhắn trong 30 ngày".

#### Tra số trước khi gửi (tùy chọn)

`GET /api/lookup-phone?phone=0912345678` – chỉ tra, không gửi. Hữu ích để hiển thị tên Zalo cho nhân viên xác nhận trước khi gửi, hoặc để lấy `threadId` sẵn.

```json
{ "ok": true, "threadId": "1234567890123456789", "name": "Nguyễn Văn A" }
```

Response là phong bì với context `GET /api/lookup-phone|res|-` (context **không** gồm query string). Lỗi giống bảng dưới. Cần cùng quyền gửi qua số điện thoại.

#### Qua WebSocket

Frame `send` dùng `phone` thay `threadId`:

```json
{ "type": "send", "reqId": "r1", "message": { "phone": "0912345678", "text": "Nội dung" } }
```

Kết quả: `{"type":"send_result","reqId":"r1","ok":true,"id":456,"threadId":"1234567890123456789","recipientName":"Nguyễn Văn A"}`; lỗi: `{"type":"send_result","reqId":"r1","ok":false,"error":"..."}` (nội dung `error` giống REST, không có mã HTTP).

#### Mã lỗi

| Mã | Khi nào | Nên xử lý |
|---|---|---|
| 400 | Số sai định dạng; truyền cả `phone` và `threadId`; `type: "group"`; thiếu `text` | Sửa dữ liệu, **không** thử lại |
| 403 | Client chưa được cấp quyền gửi qua số điện thoại | Liên hệ quản trị KZ-Messtie |
| 404 | Số chưa đăng ký Zalo, hoặc người nhận tắt tìm kiếm bằng số điện thoại | Đánh dấu số này, **không** thử lại; liên hệ người nhận qua kênh khác |
| 502 | Zalo lỗi khi tra số (vd bị giới hạn tần suất tra cứu) | Thử lại sau vài phút, có backoff |
| 503 | Bot chưa kết nối Zalo | Thử lại sau |

#### Chống spam

Các lỗi `400`, `403`, `404` của tính năng này được tính là **bị từ chối** (mục 9): quá 20 lần trong 10 phút (mặc định) thì client bị **tự khóa**. Vì vậy:
- kiểm tra định dạng số trước khi gửi;
- không gửi lại số đã trả `404`;
- không dùng API để dò hàng loạt số điện thoại.

#### Lưu ý

- KZ-Messtie lưu kết quả tra số **24 giờ** (tìm thấy) và **10 phút** (không tìm thấy). Người nhận vừa đăng ký Zalo hoặc vừa bật tìm kiếm bằng số điện thoại có thể cần chờ tối đa 10 phút.
- Zalo giới hạn số lần tra số điện thoại và số tin gửi cho **người lạ** (chưa kết bạn) mỗi ngày; vượt giới hạn có thể khiến tài khoản bot bị khóa. Hãy gửi tiết kiệm và ưu tiên gửi bằng `threadId` đã lưu.
- Tin gửi qua số điện thoại vẫn đi qua **send guard** (mục 8): có thể chờ trong hàng đợi một lúc trước khi có sự kiện `delivery`.
- Khi người nhận trả lời, tin trả lời chỉ tới client nếu client có quy tắc "Tin 1-1" **Được nhận** (mục 8).

#### Luồng khuyến nghị

1. Kiểm tra định dạng số ở phía bạn.
2. Nếu đã lưu `threadId` của số này → gửi bằng `threadId` (mục 7.1).
3. Nếu chưa → gửi bằng `phone`, nhận `202` → lưu `phone → threadId`.
4. `404` → đánh dấu số không liên hệ được qua Zalo. `502` / `503` → thử lại sau.
5. Theo dõi sự kiện `delivery` theo `id` để biết tin đã gửi thật hay lỗi.

#### Ví dụ (Node.js, dùng hàm ở mục 11)

```js
async function sendByPhone(phone, text) {
  const saved = await db.getThreadId(phone);                 // threadId đã lưu (nếu có)
  const payload = saved ? { threadId: saved, type: "user", text } : { phone, text };
  const env = sealEnvelope({ kid: "k1", key: KEYRING.k1 }, CLIENT_ID, "POST /api/send", payload);
  const r = await fetch(`${BASE}/api/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(env),
  });
  const body = await r.json();
  const res = r.headers.get("x-kzm-encrypted") === "1"
    ? openEnvelope(KEYRING, CLIENT_ID, `POST /api/send|res|${env.iv}`, body)
    : body;
  if (r.status === 202) {
    if (!saved) await db.saveThreadId(phone, res.threadId, res.recipientName);
    return res.id;                                           // chờ sự kiện delivery có id này
  }
  if (r.status === 404) await db.markNoZalo(phone);
  throw new Error(`${r.status}: ${res.error}`);
}
```

### 7.3. Các API khác

Response đều là phong bì, GET dùng context `GET /path|res|-`:

| Method | Đường dẫn | Kết quả |
|---|---|---|
| GET | `/api/status` | `{"status":"connected","detail":"","version":"1.0.0"}` – `connected` mới gửi/nhận được; `version` là phiên bản KZ-Messtie |
| GET | `/api/groups` | Các nhóm trong phạm vi của client: `[{"id","name","canReceive","canSend"}]` |
| GET | `/api/lookup-phone?phone=...` | Tra số điện thoại → `threadId`, tên Zalo (mục 7.2) |

Client gọi API quản trị → `403`.

---

## 8. Phạm vi nhận / gửi và quy tắc điều phối

Mỗi client có một hoặc nhiều **quy tắc** (quản trị cấu hình trên webapp, admin và operator đều sửa được):

| Thuộc tính | Ý nghĩa |
|---|---|
| Phạm vi | **Tin nhóm** hoặc **Tin 1-1** |
| Regex tên nhóm | (tin nhóm) Tên nhóm phải khớp, không phân biệt hoa thường. `.*` = mọi nhóm |
| Regex nội dung | (tùy chọn) Nội dung tin phải khớp |
| Chỉ khi bot được tag | (tùy chọn, tin nhóm) |
| Được nhận / Được gửi | Hai quyền tách riêng |
| Bật / tắt | |

**Nhận**
- Tin nhóm: tên nhóm khớp regex **và** (nếu có đặt) nội dung khớp regex nội dung **hoặc** bot được tag. Không đặt điều kiện phụ → nhận mọi tin của nhóm.
- Tin 1-1: quy tắc "Tin 1-1" nhận **mọi** tin nhắn cá nhân tới bot.
- Một tin khớp quy tắc của nhiều client → **mỗi client nhận một lần**.
- Tin không khớp quy tắc nào → bỏ qua (chỉ ghi log).

**Gửi**
- Vào nhóm: tên nhóm hiện tại phải khớp một quy tắc **Được gửi** của client.
- Tin 1-1: chỉ được nhắn cho người **đã nhắn tới client trong 30 ngày gần nhất** (tin 1-1 của người đó đã được điều phối tới client), và client có quy tắc "Tin 1-1" **Được gửi**.
- Tin 1-1 tới người **chưa từng nhắn**: cần quyền *Cho phép gửi tin 1-1 qua số điện thoại* của client (quyền riêng, không phải quy tắc; mặc định tắt). Có quyền này thì được gửi tới bất kỳ số điện thoại có Zalo và bất kỳ uid nào. Chi tiết ở mục 7.2. Quyền này không ảnh hưởng tin nhóm.
- Ngoài phạm vi → `403`.

Mọi tin gửi đi còn qua **send guard** chung (giới hạn tin/nhóm, tin/tài khoản, giãn cách tin trùng nội dung). Tin vượt giới hạn không bị bỏ mà chờ trong hàng đợi.

---

## 9. Chống spam

Trong một cửa sổ thời gian (mặc định 10 phút), nếu client:
- đưa vào hàng đợi quá **100 tin**, hoặc
- bị từ chối vì gửi ngoài phạm vi quá **20 lần** (kể cả lỗi `400` / `403` / `404` khi gửi hoặc tra số điện thoại, mục 7.2),

thì client bị **tự khóa**: thu hồi mọi token, ngắt WebSocket, ngừng giao sự kiện, lý do hiện trên webapp. Chỉ quản trị mở khóa được. Ngưỡng chỉnh trên webapp (tab **Vận hành → Send guard**).

---

## 10. Mã lỗi

| HTTP | Khi nào | Mã hóa? |
|---|---|---|
| 400 `bad_envelope` | Phong bì sai định dạng, sai khóa/AAD, dữ liệu bị sửa, `ts` lệch > 5 phút, `iv` dùng lại | Không |
| 400 | Thiếu / sai trường dữ liệu | Có |
| 401 | Thiếu token, token sai hoặc hết hạn | Không |
| 403 | Ngoài phạm vi, chưa có quyền gửi qua số điện thoại, client bị khóa, gọi API không được phép | Có (trừ API không được phép) |
| 404 | Số điện thoại chưa có Zalo / chặn tìm kiếm (mục 7.2) | Có |
| 404 / 405 | Sai đường dẫn / method | Không |
| 429 | `/oauth/token` sai quá nhiều lần | Không |
| 502 | Zalo lỗi khi tra số điện thoại (mục 7.2) | Có |
| 503 | Bot chưa kết nối Zalo | Có |

---

## 11. Code mẫu mã hóa

Các hàm dưới đã được kiểm tra với test vector ở mục 3.6. `keyring` là `{ kid: key(32 byte) }`, `current` là kid đang dùng để mã hóa.

### Node.js (≥ 18, không cần thư viện ngoài)

```js
import crypto from "node:crypto";

const aad = (clientId, ts, context) => Buffer.from(`1|${clientId}|${ts}|${context}`, "utf8");

export function sealEnvelope({ kid, key }, clientId, context, payload) {
  const ts = Date.now();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(aad(clientId, ts, context));
  const data = Buffer.concat([c.update(JSON.stringify(payload), "utf8"), c.final(), c.getAuthTag()]);
  return { v: 1, kid, ts, iv: iv.toString("base64"), data: data.toString("base64") };
}

export function openEnvelope(keyring, clientId, context, env, maxSkewMs = 5 * 60_000) {
  if (env?.v !== 1) throw new Error("bad version");
  if (Math.abs(Date.now() - env.ts) > maxSkewMs) throw new Error("ts skew");
  const key = keyring[env.kid];
  if (!key) throw new Error(`unknown kid ${env.kid}`);
  const raw = Buffer.from(env.data, "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(env.iv, "base64"));
  d.setAAD(aad(clientId, env.ts, context));
  d.setAuthTag(raw.subarray(raw.length - 16));
  const plain = Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]);
  return JSON.parse(plain.toString("utf8"));
}

// Gọi /api/send
const KEYRING = { k1: Buffer.from(process.env.KZM_KEY, "base64") };
const env = sealEnvelope({ kid: "k1", key: KEYRING.k1 }, CLIENT_ID, "POST /api/send", { threadId, type: "user", text: "Xin chào" });
const r = await fetch(`${BASE}/api/send`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(env),
});
const body = await r.json();
const result = r.headers.get("x-kzm-encrypted") === "1"
  ? openEnvelope(KEYRING, CLIENT_ID, `POST /api/send|res|${env.iv}`, body)
  : body;
```

### Python (`pip install cryptography`)

```python
import base64, json, os, time
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def _aad(client_id: str, ts: int, context: str) -> bytes:
    return f"1|{client_id}|{ts}|{context}".encode()

def seal_envelope(kid: str, key: bytes, client_id: str, context: str, payload) -> dict:
    ts = int(time.time() * 1000)
    iv = os.urandom(12)
    plain = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    data = AESGCM(key).encrypt(iv, plain, _aad(client_id, ts, context))  # ciphertext || tag
    return {"v": 1, "kid": kid, "ts": ts, "iv": base64.b64encode(iv).decode(), "data": base64.b64encode(data).decode()}

def open_envelope(keyring: dict, client_id: str, context: str, env: dict, max_skew_ms=300_000):
    if env.get("v") != 1:
        raise ValueError("bad version")
    if abs(time.time() * 1000 - env["ts"]) > max_skew_ms:
        raise ValueError("ts skew")
    key = keyring[env["kid"]]
    plain = AESGCM(key).decrypt(base64.b64decode(env["iv"]), base64.b64decode(env["data"]),
                                _aad(client_id, env["ts"], context))
    return json.loads(plain)
```

### C# (.NET 8, `System.Security.Cryptography.AesGcm`)

```csharp
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

public record Envelope(int v, string kid, long ts, string iv, string data);

public static class KzmEnvelope
{
    static byte[] Aad(string clientId, long ts, string context) => Encoding.UTF8.GetBytes($"1|{clientId}|{ts}|{context}");

    public static Envelope Seal(string kid, byte[] key, string clientId, string context, object payload)
    {
        long ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        byte[] iv = RandomNumberGenerator.GetBytes(12);
        byte[] plain = JsonSerializer.SerializeToUtf8Bytes(payload);
        byte[] ct = new byte[plain.Length], tag = new byte[16];
        using var gcm = new AesGcm(key, 16);
        gcm.Encrypt(iv, plain, ct, tag, Aad(clientId, ts, context));
        return new Envelope(1, kid, ts, Convert.ToBase64String(iv), Convert.ToBase64String([.. ct, .. tag]));
    }

    public static T Open<T>(IReadOnlyDictionary<string, byte[]> keyring, string clientId, string context, Envelope env, long maxSkewMs = 300_000)
    {
        if (env.v != 1) throw new CryptographicException("bad version");
        if (Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - env.ts) > maxSkewMs) throw new CryptographicException("ts skew");
        byte[] raw = Convert.FromBase64String(env.data);
        byte[] ct = raw[..^16], tag = raw[^16..], plain = new byte[ct.Length];
        using var gcm = new AesGcm(keyring[env.kid], 16);
        gcm.Decrypt(Convert.FromBase64String(env.iv), ct, tag, plain, Aad(clientId, env.ts, context));
        return JsonSerializer.Deserialize<T>(plain)!;
    }
}
```

> Với C#, đặt `JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase }` nếu model dùng tên PascalCase, để khớp các trường `threadId`, `text`, ...

---

## 12. Checklist trước khi chạy thật

- [ ] Code mã hóa cho ra đúng `data` của test vector (mục 3.6).
- [ ] Đồng bộ giờ hệ thống bằng NTP (sai quá 5 phút sẽ bị từ chối).
- [ ] Token được cache, tự lấy lại khi `401`.
- [ ] Mỗi phong bì dùng `iv` mới; response giải mã với context có `iv` của request.
- [ ] Xử lý trùng theo `id` sự kiện.
- [ ] Webhook trả `2xx` nhanh; WebSocket ack mọi `event`.
- [ ] Keyring theo `kid`, có quy trình đổi khóa (mục 3.4).
- [ ] `client_secret`, `encryption_key` lưu trong secret manager / biến môi trường.
- [ ] Chỉ gửi trong phạm vi được cấp; có giới hạn tốc độ phía mình để tránh bị khóa do spam.
- [ ] (Nếu gửi qua số điện thoại) kiểm tra định dạng số trước khi gửi, lưu `phone → threadId`, không gửi lại số đã trả `404`.
- [ ] Gọi qua HTTPS / WSS khi đi qua Internet.

---

## 13. Vận hành KZ-Messtie

### Cấu hình (`.env`)

| Biến | Bắt buộc | Mô tả |
|---|---|---|
| `ADMIN_USER` / `ADMIN_PASSWORD` | Có | Tài khoản admin đầu tiên, chỉ tạo khi DB chưa có user nào |
| `POSTGRES_PASSWORD` | Có | Mật khẩu PostgreSQL (`DATABASE_URL` khi chạy ngoài Docker) |
| `MASTER_KEY` | Có | 32 byte base64 (`openssl rand -base64 32`), mã hóa khóa AES của client trong DB. **Mất/đổi → phải cấp lại khóa mã hóa cho mọi client.** Sao lưu riêng, không để cùng bản backup DB |
| `SESSION_TTL_HOURS` | Không | Phiên đăng nhập webapp, mặc định 12 giờ |
| `TOKEN_TTL_SEC` | Không | Access token của client, mặc định 3600 giây |
| `COOKIE_SECURE` | Không | `true` khi chạy sau HTTPS |
| `PORT` | Không | Mặc định 3000 |

Triển khai: `docker compose up -d --build`. Đăng nhập webapp bằng tài khoản admin, đăng nhập Zalo bằng QR (tab **Vận hành**), tạo client và quy tắc.

### Webapp

| Tab | Nội dung | Quyền |
|---|---|---|
| Vận hành | Tài khoản Zalo (QR), gửi tin 1-1 qua số điện thoại, send guard + chống spam, hàng đợi gửi | admin, operator |
| Điều phối | Quy tắc, công cụ thử quy tắc, danh sách nhóm và client khớp | admin, operator |
| Lịch sử | Tin đến 30 ngày, trạng thái giao từng client, giao lại | admin, operator |
| Clients | Danh sách (kênh, online, tin chờ, lỗi). Tạo / sửa (kể cả quyền gửi qua số điện thoại) / khóa / secret mới / khóa mã hóa mới / xóa | xem: mọi user; quản lý: admin |
| Người dùng | Quản lý user webapp | admin |
| Logs | Log trực tiếp | admin, operator |

### Khuyến nghị
- Đặt KZ-Messtie sau reverse proxy **HTTPS** (WebSocket cần proxy hỗ trợ `Upgrade`), đặt `COOKIE_SECURE=true`.
- Chỉ chạy **một** instance cho mỗi tài khoản Zalo.
- Mỗi hệ thống tích hợp dùng một client riêng để dễ phân quyền và thu hồi.
- Webapp khóa đăng nhập 15 phút sau 5 lần sai mật khẩu (theo IP + tên đăng nhập).
