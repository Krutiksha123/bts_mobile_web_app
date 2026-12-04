import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

const PROD = process.env.NODE_ENV === 'production';

/** Refuse to start a production server with missing or sample secrets. */
function checkEnvironment() {
  const problems: string[] = [];
  if (!process.env.DATABASE_URL) problems.push('DATABASE_URL is not set');
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    const v = process.env[key] ?? '';
    if (PROD && (v.length < 32 || /change-me/i.test(v))) problems.push(`${key} must be a random value of at least 32 characters`);
  }
  if (PROD && process.env.JWT_ACCESS_SECRET && process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
    problems.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
  }
  if (problems.length) {
    new Logger('Startup').error(`Not starting:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
}

async function bootstrap() {
  checkEnvironment();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Behind nginx or a load balancer, use the client's address for rate limits and audit logs.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  app.use(helmet());
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()),
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();

  // API docs are on by default in development; set API_DOCS=true to keep them in production.
  if (!PROD || process.env.API_DOCS === 'true') {
    const config = new DocumentBuilder()
      .setTitle('BuildINT One API')
      .setDescription('Phase 1: employee and work management')
      .setVersion(process.env.APP_VERSION ?? '0.1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  }

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  new Logger('Startup').log(`BuildINT One API on port ${port} (${PROD ? 'production' : 'development'})`);
}
bootstrap();
