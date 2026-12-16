"use client";

import { LockOutlined, MailOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Form, Input, Typography } from "antd";
import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { ShopLogo } from "@/components/common/shop-logo";

type Credentials = {
  email: string;
  password: string;
};

export function SignInForm({
  displayName,
  wordmark,
  tagline,
  logoUrl,
}: {
  displayName: string;
  wordmark: string;
  tagline: string;
  logoUrl?: string;
}) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(values: Credentials) {
    setError("");
    setSubmitting(true);
    try {
      const destination =
        new URLSearchParams(window.location.search).get("next") || "/dashboard";
      const result = await authClient.signIn.email({
        email: values.email,
        password: values.password,
        callbackURL: destination,
      });
      if (result.error) {
        setError(
          result.error.code === "INVALID_ORIGIN"
            ? "Địa chỉ admin chưa khớp cấu hình đăng nhập trên server."
            : result.error.status === 401
              ? "Email hoặc mật khẩu chưa đúng."
              : "Không thể đăng nhập lúc này. Hãy thử lại.",
        );
        return;
      }
      window.location.assign(destination);
    } catch {
      setError("Không thể đăng nhập lúc này. Hãy thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <Card className="auth-card" variant="borderless">
        {logoUrl && logoUrl !== "/cai-tiem-sua-logo.png" ? (
          <div
            className="auth-logo"
            role="img"
            aria-label={`Logo ${displayName}`}
            style={{ "--auth-logo-url": `url("${logoUrl}")` } as CSSProperties}
          />
        ) : (
          <div className="auth-wordmark">
            <ShopLogo name={wordmark} />
          </div>
        )}
        <Typography.Paragraph className="auth-tagline">
          {tagline}
        </Typography.Paragraph>
        <Typography.Title level={3}>Đăng nhập vận hành</Typography.Title>
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <Form<Credentials>
          layout="vertical"
          requiredMark={false}
          onFinish={submit}
        >
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true, message: "Hãy nhập email." },
              { type: "email", message: "Email chưa đúng định dạng." },
            ]}
          >
            <Input
              autoComplete="email"
              prefix={<MailOutlined />}
              placeholder="Email của bạn"
              size="large"
            />
          </Form.Item>
          <Form.Item
            name="password"
            label="Mật khẩu"
            rules={[{ required: true, message: "Hãy nhập mật khẩu." }]}
          >
            <Input.Password
              autoComplete="current-password"
              prefix={<LockOutlined />}
              size="large"
            />
          </Form.Item>
          <Button
            type="primary"
            htmlType="submit"
            loading={submitting}
            block
            size="large"
          >
            Đăng nhập
          </Button>
        </Form>
        <Link href="/sign-in/storefront-setup">Thiết lập chủ quán lần đầu</Link>
      </Card>
    </main>
  );
}
