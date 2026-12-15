const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createBatchSchema, updateBatchSchema, publishFromScanSchema, validate,
} = require('../src/modules/seafood/batch.validation');

const batch = {
  vessel_id: '10000000-0000-4000-8000-000000000001',
  species_id: '20000000-0000-4000-8000-000000000001',
  quantity_kg: '50',
};

test('Đăng từ ảnh quét giữ tên chi tiết cùng ID nhóm', () => {
  const { value, error } = publishFromScanSchema.validate({
    ...batch,
    price_per_kg: '70000',
    species_detail_name: ' Cá Ngừ Bông (Cá Ngừ Chấm) ',
  });
  assert.ifError(error);
  assert.equal(value.species_id, batch.species_id);
  assert.equal(value.species_detail_name, 'Cá Ngừ Bông (Cá Ngừ Chấm)');
});

test('Tên chi tiết là tùy chọn và có giới hạn 150 ký tự', () => {
  for (const [schema, fields] of [
    [publishFromScanSchema, { ...batch, price_per_kg: '70000' }],
    [createBatchSchema, batch],
    [updateBatchSchema, { quantity_kg: 10 }],
  ]) {
    assert.ifError(schema.validate(fields).error);
    const empty = schema.validate({ ...fields, species_detail_name: '   ' });
    assert.ifError(empty.error);
    assert.equal(empty.value.species_detail_name, '');
    assert.ok(schema.validate({ ...fields, species_detail_name: 'a'.repeat(151) }).error);
  }
});

test('Cập nhật phân biệt bỏ qua tên chi tiết với chủ động xóa tên', () => {
  const update = validate(updateBatchSchema);
  const request = { body: { quantity_kg: 20 } };
  update(request, {}, () => {});
  assert.equal(request.body.species_detail_name, undefined);
  request.body.species_detail_name = '   ';
  update(request, {}, () => {});
  assert.equal(request.body.species_detail_name, null);
});
