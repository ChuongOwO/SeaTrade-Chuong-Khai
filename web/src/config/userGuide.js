// Nội dung trang Hướng Dẫn. Tên nút phải khớp đúng chữ trên web / ứng dụng di động.
export const USER_GUIDE = [
  {
    id: 'quan-tri-vien',
    title: 'Quản trị viên (trang web này)',
    intro: 'Dùng menu bên trái để chuyển giữa các mục.',
    tasks: [
      {
        title: 'Xem tình hình chung',
        steps: [
          'Mở Web Admin để xem sản lượng, giá chốt đơn và các mẻ đang rao bán.',
          'Mở Thống Kê để xem theo khoảng thời gian.',
          'Bấm Tải lại khi muốn cập nhật số liệu mới nhất.',
        ],
      },
      {
        title: 'Xử lý đơn hàng',
        steps: [
          'Mở Đơn Hàng, tìm đơn và mở phần chi tiết.',
          'Chuyển trạng thái khi hàng đang giao, đã giao hoặc khi đơn bị hủy.',
          'Kiểm tra thông tin thanh toán trong chi tiết trước khi kết thúc đơn.',
        ],
      },
      {
        title: 'Quản lý tài khoản',
        steps: [
          'Mở Người Dùng, tìm theo tên, số điện thoại hoặc email.',
          'Bấm Khóa để tạm chặn một tài khoản, bấm Mở khóa để cho dùng lại. Thay đổi có hiệu lực ngay.',
          'Bấm Xóa khi tài khoản không còn dùng. Không xóa được tài khoản còn đơn chưa hoàn tất.',
          'Muốn lấy lại tài khoản đã xóa: chọn bộ lọc Đã xóa rồi bấm Khôi phục. Tàu và mẻ hàng phải bật lại riêng.',
        ],
      },
      {
        title: 'Quản lý tàu và loài hải sản',
        steps: [
          'Mở Đội Tàu để thêm, sửa hoặc xóa tàu. Tàu đã có mẻ hàng thì không xóa được, hãy đổi trạng thái.',
          'Mở Loài Hải Sản để thêm, sửa hoặc tạm ngưng một loài.',
          'Mở Bản Đồ Hải Trình để xem vị trí tàu và khoảng cách giữa các tàu.',
        ],
      },
      {
        title: 'Hỏi Trợ Lý AI',
        steps: [
          'Mở Trợ Lý AI và hỏi bằng tiếng Việt, ví dụ: "Tàu nào chưa gửi vị trí GPS?".',
          'Khi trợ lý đề xuất thay đổi dữ liệu, đọc kỹ từng phiếu rồi mới xác nhận.',
          'Xóa tàu là vĩnh viễn. Từ chối phiếu nếu chưa chắc chắn.',
        ],
      },
    ],
  },
  {
    id: 'ngu-dan',
    title: 'Ngư dân (ứng dụng di động)',
    intro: 'Dành cho người bán hải sản.',
    tasks: [
      {
        title: 'Bắt đầu',
        steps: [
          'Mở ứng dụng, bấm Mở tài khoản mới và chọn Ngư Dân.',
          'Bấm Đăng ký tàu, nhập biển số, tên tàu và tải trọng.',
          'Ở tab Bản Đồ, bấm Bật Định Vị Vùng Biển và cho phép dùng vị trí.',
        ],
      },
      {
        title: 'Đăng bán một mẻ hải sản',
        steps: [
          'Bấm nút Quét, chụp ảnh hoặc chọn ảnh từ thư viện. Chụp đủ sáng và rõ con vật.',
          'Xem loài mà ứng dụng nhận ra. Nếu chưa đúng, chụp lại.',
          'Bấm Đăng Bán Ngay, nhập khối lượng và giá mỗi kg. Giá gợi ý chỉ để tham khảo.',
        ],
      },
      {
        title: 'Thương lượng và nhận tiền',
        steps: [
          'Khi có người chào giá, mở Lịch Sử rồi vào Chat. Chọn Chấp nhận, Trả giá hoặc Từ chối.',
          'Mỗi lần chốt là bán cả mẻ. Đề xuất giá có hiệu lực trong 24 giờ.',
          'Sau khi nhận tiền, mở đơn và bấm xác nhận đã nhận tiền. Chỉ xác nhận khi đã thấy tiền.',
        ],
      },
    ],
  },
  {
    id: 'thuong-lai',
    title: 'Thương lái (ứng dụng di động)',
    intro: 'Dành cho người mua hải sản.',
    tasks: [
      {
        title: 'Tìm hàng',
        steps: [
          'Mở ứng dụng, bấm Mở tài khoản mới và chọn Thương Lái.',
          'Mở tab Thị Trường để xem loài, khối lượng và giá của các mẻ đang bán.',
        ],
      },
      {
        title: 'Mua hàng',
        steps: [
          'Đồng ý với giá niêm yết: bấm Mua ngay. Mẻ được giữ 15 phút để bạn thanh toán qua VNPay.',
          'Muốn trả giá: bấm Thương lượng, rồi gửi đề xuất giá trong khung chat.',
          'Mỗi lần mua là mua cả mẻ.',
        ],
      },
      {
        title: 'Thanh toán và đến nhận hàng',
        steps: [
          'Mở Lịch Sử, vào Giao dịch và bấm Thanh toán VNPay, hoặc trả trực tiếp cho người bán.',
          'Khi người bán gửi vị trí tàu trong chat, bấm Chỉ đường đi để xem đường tới tàu.',
        ],
      },
    ],
  },
  {
    id: 'xu-ly-su-co',
    title: 'Khi gặp sự cố',
    intro: 'Thử các cách này trước khi liên hệ quản trị viên.',
    tasks: [
      {
        title: 'Không đăng nhập được',
        steps: [
          'Kiểm tra lại số điện thoại và mật khẩu.',
          'Trên ứng dụng, bấm Quên mật khẩu? Nếu chức năng đang tạm tắt, hãy liên hệ quản trị viên.',
          'Nếu ứng dụng báo tài khoản bị khóa hoặc bị xóa, hãy liên hệ quản trị viên.',
        ],
      },
      {
        title: 'Không thấy tàu trên bản đồ',
        steps: [
          'Kiểm tra đã đăng ký tàu và đã bật định vị trong ứng dụng.',
          'Cho phép ứng dụng dùng vị trí trong phần cài đặt của điện thoại.',
          'Đảm bảo điện thoại có mạng, rồi chờ khoảng 30 giây.',
        ],
      },
      {
        title: 'Không nhận ra hải sản trong ảnh',
        steps: [
          'Chụp gần hơn, đủ sáng, không bị mờ hoặc bị che.',
          'Ảnh phải nhỏ hơn 10 MB. Không phải loài nào cũng nhận diện được.',
        ],
      },
      {
        title: 'Không chốt hoặc không mua được mẻ hàng',
        steps: [
          'Mẻ có thể đã bán hoặc đang được giữ cho người khác. Mở lại Thị Trường để kiểm tra.',
          'Nếu người bán vừa đổi khối lượng, hãy mở lại mẻ và gửi đề xuất mới.',
        ],
      },
    ],
  },
];
