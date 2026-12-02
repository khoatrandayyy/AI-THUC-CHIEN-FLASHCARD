import type { Card, Deck, DraftCard } from '../types';
import { createId, getDb } from './db';

interface SampleDeckBlueprint {
  title: string;
  description: string;
  cards: DraftCard[];
}

const SAMPLE_DECKS: SampleDeckBlueprint[] = [
  {
    title: 'Kiến thức Lập trình Web cơ bản',
    description: 'Các khái niệm nền tảng về HTTP, DOM, JavaScript bất đồng bộ và lưu trữ trình duyệt.',
    cards: [
      {
        question: 'Mã trạng thái HTTP 404 biểu thị điều gì?',
        correctAnswer: 'Không tìm thấy tài nguyên được yêu cầu trên máy chủ',
        distractors: [
          'Yêu cầu thành công và có dữ liệu trả về',
          'Người dùng chưa xác thực danh tính',
          'Máy chủ gặp lỗi nội bộ không xác định',
        ],
        explanation: '404 Not Found nghĩa là server hiểu yêu cầu nhưng không tìm thấy tài nguyên tại đường dẫn đó.',
      },
      {
        question: 'Phương thức HTTP nào được thiết kế để tạo mới tài nguyên hoặc gửi dữ liệu xử lý?',
        correctAnswer: 'POST',
        distractors: ['GET', 'HEAD', 'OPTIONS'],
        explanation: 'POST gửi payload trong thân request để tạo tài nguyên mới hoặc kích hoạt xử lý phía server.',
      },
      {
        question: 'API trình duyệt nào cho phép lưu trữ dữ liệu có cấu trúc dung lượng lớn và truy vấn bất đồng bộ theo index?',
        correctAnswer: 'IndexedDB',
        distractors: ['localStorage', 'sessionStorage', 'document.cookie'],
        explanation: 'IndexedDB là cơ sở dữ liệu NoSQL bất đồng bộ ngay trong trình duyệt, hỗ trợ transaction và index.',
      },
      {
        question: 'Trong DOM, `event.preventDefault()` có tác dụng gì?',
        correctAnswer: 'Ngăn hành vi mặc định của trình duyệt đối với sự kiện đó',
        distractors: [
          'Ngăn sự kiện lan truyền lên các phần tử cha',
          'Xóa toàn bộ event listener đang gắn trên phần tử',
          'Tạm dừng luồng JavaScript chính trong 1 giây',
        ],
        explanation: 'preventDefault() chặn hành động mặc định (như submit form reload trang), còn stopPropagation() mới chặn nổi bọt.',
      },
      {
        question: 'Từ khóa `await` trong JavaScript chỉ có thể dùng trực tiếp bên trong ngữ cảnh nào (ngoài top-level module)?',
        correctAnswer: 'Bên trong một hàm được khai báo với `async`',
        distractors: [
          'Bên trong mọi hàm callback của `Array.prototype.forEach`',
          'Bên trong hàm khởi tạo `constructor` của class',
          'Chỉ bên trong khối `try...catch` đồng bộ',
        ],
        explanation: '`await` tạm dừng thực thi của hàm `async` cho tới khi Promise giải quyết xong.',
      },
      {
        question: 'Mục đích chính của thuộc tính `alt` trên thẻ HTML `<img>` là gì?',
        correctAnswer: 'Cung cấp văn bản thay thế cho trình đọc màn hình và khi ảnh không tải được',
        distractors: [
          'Tự động nén dung lượng ảnh trước khi hiển thị',
          'Đặt độ trễ tải ảnh theo mili-giây',
          'Chuyển đổi ảnh PNG sang định dạng WebP',
        ],
        explanation: 'Thuộc tính `alt` giúp đảm bảo khả năng truy cập (accessibility) và hiển thị mô tả nếu ảnh bị lỗi.',
      },
      {
        question: 'Chính sách CORS (Cross-Origin Resource Sharing) do thành phần nào thực thi để bảo vệ người dùng?',
        correctAnswer: 'Trình duyệt web dựa trên các header phản hồi từ máy chủ',
        distractors: [
          'Trình biên dịch TypeScript khi build mã nguồn',
          'Hệ điều hành khi mở kết nối TCP',
          'Công cụ đóng gói CSS khi tạo bundle',
        ],
        explanation: 'Trình duyệt kiểm tra header `Access-Control-Allow-*` do server trả về trước khi cho JS đọc response khác origin.',
      },
    ],
  },
  {
    title: 'Tiếng Anh chuyên ngành IT',
    description: 'Thuật ngữ tiếng Anh cốt lõi thường gặp trong tài liệu kỹ thuật, phỏng vấn và phát triển phần mềm.',
    cards: [
      {
        question: 'Thuật ngữ "Latency" trong hệ thống mạng và API có nghĩa là gì?',
        correctAnswer: 'Độ trễ thời gian từ khi gửi yêu cầu đến khi bắt đầu nhận phản hồi',
        distractors: [
          'Tổng lượng dữ liệu tối đa truyền được mỗi giây',
          'Số lượng người dùng đồng thời tối đa của máy chủ',
          'Tỷ lệ phần trăm các gói tin bị mã hóa',
        ],
        explanation: 'Latency đo thời gian phản hồi (ms), khác với Throughput đo thông lượng (requests/s hoặc MB/s).',
      },
      {
        question: 'Một thao tác "Idempotent" trong thiết kế API có tính chất gì?',
        correctAnswer: 'Thực hiện lặp lại nhiều lần cho cùng kết quả trạng thái như thực hiện một lần',
        distractors: [
          'Tự động mã hóa toàn bộ tham số truy vấn',
          'Chỉ cho phép gọi một lần duy nhất trong suốt vòng đời ứng dụng',
          'Luôn trả về dữ liệu khác nhau sau mỗi lần gọi',
        ],
        explanation: 'Ví dụ `PUT` hoặc `DELETE` là idempotent: gọi 1 lần hay nhiều lần với cùng input thì trạng thái tài nguyên cuối cùng vẫn như nhau.',
      },
      {
        question: '"Serialization" là quá trình nào?',
        correctAnswer: 'Chuyển đổi cấu trúc dữ liệu/đối tượng trong bộ nhớ thành định dạng để lưu trữ hoặc truyền tải',
        distractors: [
          'Chạy các tác vụ theo thứ tự song song trên nhiều nhân CPU',
          'Xóa các đối tượng không còn tham chiếu khỏi bộ nhớ heap',
          'Kiểm tra kiểu dữ liệu tĩnh trước khi chạy chương trình',
        ],
        explanation: 'Ví dụ `JSON.stringify()` chuyển object JavaScript thành chuỗi JSON để gửi qua mạng hoặc lưu file.',
      },
      {
        question: '"Refactoring" trong kỹ thuật phần mềm nhằm mục đích chính là gì?',
        correctAnswer: 'Cải thiện cấu trúc nội bộ của mã nguồn mà không làm thay đổi hành vi bên ngoài',
        distractors: [
          'Thêm tính năng mới cho người dùng cuối càng nhanh càng tốt',
          'Bỏ qua kiểm thử để giảm thời gian phát hành',
          'Thay đổi giao diện người dùng và giữ nguyên toàn bộ mã xử lý cũ',
        ],
        explanation: 'Refactoring giúp code sạch, dễ đọc, dễ bảo trì hơn trong khi vẫn giữ nguyên kết quả đầu ra với cùng đầu vào.',
      },
      {
        question: '"Throughput" đo lường đại lượng nào của một hệ thống?',
        correctAnswer: 'Số lượng công việc hoặc đơn vị dữ liệu hệ thống xử lý được trong một đơn vị thời gian',
        distractors: [
          'Thời gian khởi động lại máy chủ sau khi gặp sự cố',
          'Dung lượng bộ nhớ RAM tối thiểu để chạy ứng dụng',
          'Khoảng cách địa lý giữa máy khách và trung tâm dữ liệu',
        ],
        explanation: 'Throughput thường tính bằng RPS (requests per second) hoặc Mbps.',
      },
      {
        question: '"Concurrency" (tính đồng thời) khác gì so với việc chỉ chạy tuần tự?',
        correctAnswer: 'Khả năng quản lý và xen kẽ tiến trình của nhiều tác vụ trong cùng khoảng thời gian',
        distractors: [
          'Yêu cầu bắt buộc mọi tác vụ phải chạy trên các máy chủ vật lý riêng biệt',
          'Khóa toàn bộ hệ thống cho đến khi tác vụ đầu tiên kết thúc',
          'Tăng gấp đôi dung lượng lưu trữ của cơ sở dữ liệu',
        ],
        explanation: 'Concurrency nói về cấu trúc xử lý nhiều tác vụ chồng lấn về mặt thời gian (ví dụ Event Loop, async I/O).',
      },
      {
        question: '"Polymorphism" (tính đa hình) trong lập trình hướng đối tượng cho phép điều gì?',
        correctAnswer: 'Các đối tượng thuộc lớp khác nhau phản hồi cùng một thông điệp/phương thức theo cách riêng',
        distractors: [
          'Ẩn hoàn toàn mọi thuộc tính khỏi các phương thức bên trong chính lớp đó',
          'Sao chép nguyên vẹn mã nguồn giữa các file mà không dùng hàm',
          'Biên dịch mã nguồn thành nhiều ngôn ngữ tự nhiên khác nhau',
        ],
        explanation: 'Đa hình cho phép code gọi cùng một interface chung nhưng hành vi cụ thể phụ thuộc vào lớp thực thi.',
      },
    ],
  },
];

let inFlightSeed: Promise<boolean> | null = null;

/**
 * Seeds the 2 sample decks into IndexedDB exactly once.
 * Uses the `meta` store key `'seeded'` so deleting all decks afterward will NOT trigger re-seeding.
 */
export async function ensureSeededOnce(): Promise<boolean> {
  if (inFlightSeed) {
    return inFlightSeed;
  }

  inFlightSeed = (async () => {
    const db = await getDb();
    const seededMeta = await db.get('meta', 'seeded');
    if (seededMeta?.value === true) {
      return false;
    }

    const existingDeckCount = await db.count('decks');
    if (existingDeckCount > 0) {
      await db.put('meta', { key: 'seeded', value: true });
      return false;
    }

    const now = Date.now();
    const decks: Deck[] = [];
    const cards: Card[] = [];

    SAMPLE_DECKS.forEach((blueprint, deckIndex) => {
      const deckId = createId();
      const deckTime = now + deckIndex;
      decks.push({
        id: deckId,
        title: blueprint.title,
        description: blueprint.description,
        createdAt: deckTime,
        updatedAt: deckTime,
      });

      blueprint.cards.forEach((draft, cardIndex) => {
        const cardTime = now + deckIndex * 100 + cardIndex;
        cards.push({
          id: createId(),
          deckId,
          question: draft.question,
          correctAnswer: draft.correctAnswer,
          distractors: [...draft.distractors] as [string, string, string],
          explanation: draft.explanation,
          wrongCount: 0,
          needsReview: false,
          createdAt: cardTime,
          updatedAt: cardTime,
        });
      });
    });

    const tx = db.transaction(['decks', 'cards', 'meta'], 'readwrite');
    await Promise.all([
      ...decks.map((deck) => tx.objectStore('decks').put(deck)),
      ...cards.map((card) => tx.objectStore('cards').put(card)),
      tx.objectStore('meta').put({ key: 'seeded', value: true }),
      tx.done,
    ]);

    return true;
  })();

  try {
    return await inFlightSeed;
  } finally {
    inFlightSeed = null;
  }
}
