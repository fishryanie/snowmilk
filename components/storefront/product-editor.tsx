'use client';

import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { AutoComplete, Button, Checkbox, Form, Input, InputNumber, Select, Space, Switch, Typography } from 'antd';
import { OnlineImageUpload } from './shared';

export const availabilityOptions = [
  { value: 'available', label: 'Đang bán online' },
  { value: 'sold_out', label: 'Tạm hết món' },
  { value: 'hidden', label: 'Ẩn khỏi app' },
];

export function OnlineProductFields({
  saving,
  setUploading,
  categories,
}: {
  saving: boolean;
  setUploading: (busy: boolean) => void;
  categories: { label: string; value: string }[];
}) {
  const form = Form.useFormInstance();
  const unlimitedToppings = Form.useWatch('unlimitedToppings', form);
  const active = Form.useWatch('isActive', form);
  return (
    <section className='product-online-fields'>
      {active === false && (
        <Typography.Paragraph type='secondary'>Sản phẩm ngừng bán sẽ được ẩn trên app.</Typography.Paragraph>
      )}
      <div className='product-onboarding-grid'>
        <Form.Item
          name={['online', 'category']}
          label='Phân loại trên menu'
          rules={[{ max: 80, message: 'Tối đa 80 ký tự.' }]}
          tooltip='Để trống để dùng nhóm sản phẩm.'>
          <AutoComplete options={categories} allowClear placeholder='Theo nhóm sản phẩm' />
        </Form.Item>
        <Form.Item
          name={['online', 'unit']}
          label='Đơn vị bán'
          rules={[{ required: true, whitespace: true, message: 'Nhập đơn vị bán.' }]}>
          <Input maxLength={40} placeholder='ly, chai, phần…' />
        </Form.Item>
        <Form.Item name={['online', 'status']} label='Trạng thái trên app'>
          <Select options={availabilityOptions} />
        </Form.Item>
        <Form.Item
          name={['online', 'sortOrder']}
          label='Thứ tự trên menu'
          rules={[{ required: true, message: 'Nhập thứ tự hiển thị.' }]}>
          <InputNumber min={0} max={10000} precision={0} style={{ width: '100%' }} />
        </Form.Item>
      </div>
      <div className='product-online-media'>
        <div>
          <Form.Item name={['online', 'description']} label='Mô tả món'>
            <Input.TextArea rows={2} maxLength={800} showCount />
          </Form.Item>
          <Form.Item name={['online', 'badge']} label='Nhãn trên ảnh'>
            <Input maxLength={30} placeholder='Bán chạy, Món mới…' />
          </Form.Item>
          <Form.Item name={['online', 'imagePosition']} label='Vị trí ảnh trong khung'>
            <Select
              options={[
                { value: 'center', label: 'Chính giữa' },
                { value: 'top', label: 'Phía trên' },
                { value: 'bottom', label: 'Phía dưới' },
              ]}
            />
          </Form.Item>
        </div>
        <Form.Item name={['online', 'imageUrl']} label='Ảnh sản phẩm'>
          <OnlineImageUpload kind='product' disabled={saving} onBusyChange={setUploading} />
        </Form.Item>
      </div>
      <Typography.Title level={5}>Topping tùy chọn</Typography.Title>
      <Form.Item label='Số lượng chọn tối đa' tooltip='Giới hạn số loại topping khách có thể chọn cho mỗi phần.'>
        <Space wrap align='start'>
          <Form.Item
            name={['online', 'maxToppings']}
            rules={
              unlimitedToppings
                ? []
                : [{ required: true, type: 'integer', min: 1, message: 'Nhập số nguyên từ 1 trở lên.' }]
            }
            style={{ marginBottom: 0 }}>
            <InputNumber
              min={1}
              precision={0}
              disabled={saving || unlimitedToppings}
              aria-label='Số lượng topping chọn tối đa'
            />
          </Form.Item>
          <Form.Item name='unlimitedToppings' valuePropName='checked' noStyle>
            <Checkbox>Không giới hạn</Checkbox>
          </Form.Item>
        </Space>
      </Form.Item>
      <Form.List name={['online', 'toppings']}>
        {(fields, { add, remove }) => (
          <Space orientation='vertical' size={12} style={{ width: '100%' }}>
            {fields.map(({ key, name, ...rest }) => (
              <div key={key} className='product-online-topping'>
                <Form.Item {...rest} name={[name, 'id']} hidden>
                  <Input />
                </Form.Item>
                <Form.Item
                  {...rest}
                  name={[name, 'name']}
                  label='Tên topping'
                  rules={[{ required: true, whitespace: true, message: 'Nhập tên topping.' }]}>
                  <Input maxLength={60} />
                </Form.Item>
                <Form.Item
                  {...rest}
                  name={[name, 'price']}
                  label='Giá thêm (đ)'
                  rules={[{ required: true, message: 'Nhập giá topping.' }]}>
                  <InputNumber min={0} max={10000000} precision={0} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item
                  {...rest}
                  name={[name, 'available']}
                  label='Cho chọn'
                  valuePropName='checked'
                  style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
                <Button
                  aria-label='Xóa topping'
                  danger
                  type='text'
                  icon={<MinusCircleOutlined />}
                  onClick={() => remove(name)}
                />
              </div>
            ))}
            <Button
              icon={<PlusOutlined />}
              disabled={fields.length >= 12}
              onClick={() => add({ id: crypto.randomUUID(), name: '', price: 0, available: true })}>
              Thêm topping
            </Button>
          </Space>
        )}
      </Form.List>
    </section>
  );
}
