import api from '../../services/api';

// Chỉ chấp nhận kết quả đúng mã nhân viên và khoảng ngày đã yêu cầu.
export async function fetchEmployeeOrders({ start, end, employeeId, team, signal }) {
  const { data } = await api.get('/sales/employee-orders', {
    params: { start, end, employeeId, team },
    signal,
    timeout: 120000,
  });
  if (
    data?.success !== true || data.start !== start || data.end !== end ||
    data.employeeId !== employeeId || data.team !== team || !Array.isArray(data.orders)
  ) {
    throw new Error('Dữ liệu đơn hàng trả về không khớp nhân viên hoặc thời gian đang chọn.');
  }
  return data;
}
