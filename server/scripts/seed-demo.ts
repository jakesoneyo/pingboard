/**
 * 데모 데이터 시드(멱등). `admin` 계정이 이미 있으면 아무것도 하지 않고 종료한다
 * (DATA-MODEL 4-3). 운영 DB 오염을 막기 위해 CI에서는 이 스크립트를 실행하지 않는다.
 *
 * 비밀번호는 admin을 포함해 전부 정상 bcrypt 해시 경로를 탄다 — 인증 우회 없음.
 * 실행: `npm run seed` (운영 데모 초기화: `RESET=1 npm run seed`)
 */
import * as bcrypt from 'bcrypt';
import dataSource from '../src/config/data-source';
import { Comment } from '../src/comments/comment.entity';
import { Notification } from '../src/notifications/notification.entity';
import { Post } from '../src/posts/post.entity';
import { User } from '../src/users/user.entity';

const BCRYPT_COST = 10;

async function main(): Promise<void> {
  await dataSource.initialize();

  const users = dataSource.getRepository(User);
  const posts = dataSource.getRepository(Post);
  const comments = dataSource.getRepository(Comment);
  const notifications = dataSource.getRepository(Notification);

  // RESET=1: 운영 데모 데이터를 최신 시드로 되돌릴 때만 사용 — 유저는 유지하고 글/댓글/알림만 재생성한다.
  const reset = process.env.RESET === '1';
  const existingAdmin = await users.findOne({ where: { email: 'admin' } });
  if (existingAdmin && !reset) {
    console.log('admin 계정이 이미 존재합니다 — 시드를 스킵합니다.');
    await dataSource.destroy();
    return;
  }
  if (reset) {
    await notifications.createQueryBuilder().delete().execute();
    await comments.createQueryBuilder().delete().execute();
    await posts.createQueryBuilder().delete().execute();
  }

  const upsertUser = async (email: string, nickname: string, pw: string) =>
    (await users.findOne({ where: { email } })) ??
    users.save(
      users.create({
        email,
        nickname,
        passwordHash: await bcrypt.hash(pw, BCRYPT_COST),
      }),
    );
  const admin = await upsertUser('admin', '데모관리자', 'admin');
  const demo1 = await upsertUser('demo1@pingboard.dev', 'demo1', 'demo1234');
  const demo2 = await upsertUser('demo2@pingboard.dev', 'demo2', 'demo1234');

  // 시각은 실행 시점 기준 상대값 — 데모 화면이 항상 "방금 활동한 게시판"처럼 보이도록.
  const ago = (min: number) => new Date(Date.now() - min * 60_000);
  const DAY = 1440;

  const [p1, p2, p3] = await posts.save([
    posts.create({
      authorId: admin.id,
      title: '실시간 알림 테스트 — 이 글에 댓글을 달아보세요',
      content:
        '다른 계정(demo1/demo2)으로 이 글에 댓글을 달면 admin 화면의 종 뱃지가 새로고침 없이 바로 올라갑니다. 탭을 여러 개 열어두고 확인해 보세요.',
      createdAt: ago(3 * DAY),
    }),
    posts.create({
      authorId: admin.id,
      title: 'pingboard에 오신 것을 환영합니다',
      content:
        'WebSocket(Socket.IO)으로 댓글 알림을 실시간 전달하는 미니 게시판입니다. 연결 상태 배지와 다중 탭 동기화도 직접 확인할 수 있어요.',
      createdAt: ago(2 * DAY),
    }),
    posts.create({
      authorId: admin.id,
      title: '알림 읽음 처리는 어떻게 동기화되나요?',
      content:
        '한 탭에서 알림을 읽으면 같은 계정의 다른 탭 뱃지도 함께 줄어듭니다. 서버가 유저별 소켓 룸으로 읽음 이벤트를 브로드캐스트하기 때문입니다.',
      createdAt: ago(DAY),
    }),
  ]);
  const [p4, p5] = await posts.save([
    posts.create({
      authorId: demo1.id,
      title: '재연결 시 알림이 누락되지 않나요?',
      content:
        '서버가 재시작되거나 네트워크가 끊겼다 돌아오면 REST로 알림 목록을 재동기화해서 id 기준으로 중복 없이 합칩니다.',
      createdAt: ago(5 * 60),
    }),
    posts.create({
      authorId: demo2.id,
      title: '내 글 탭 사용 후기',
      content:
        '내가 쓴 글만 모아볼 수 있어서 편하네요. 댓글 수도 한눈에 보입니다.',
      createdAt: ago(90),
    }),
  ]);

  // admin 소유 글 p1~p3에 보조 유저들이 단 댓글 — 알림의 recipient는 항상 admin. p4/p5는 admin이 댓글 작성자.
  const [c1, c2, c3, c4, c5] = await comments.save([
    comments.create({
      postId: p1.id,
      authorId: demo1.id,
      content: '좋은 글이네요! 알림이 정말 바로 오네요.',
      createdAt: ago(40),
    }),
    comments.create({
      postId: p1.id,
      authorId: demo2.id,
      content: '저도 동의합니다. 탭 두 개로 확인해 봤어요.',
      createdAt: ago(12),
    }),
    comments.create({
      postId: p2.id,
      authorId: demo1.id,
      content: '환영합니다!',
      createdAt: ago(DAY),
    }),
    comments.create({
      postId: p2.id,
      authorId: demo2.id,
      content: '연결 배지 디자인이 깔끔하네요.',
      createdAt: ago(20 * 60),
    }),
    comments.create({
      postId: p3.id,
      authorId: demo1.id,
      content: '룸 기반 브로드캐스트면 탭이 몇 개든 한 번에 되겠네요.',
      createdAt: ago(8 * 60),
    }),
  ]);
  await comments.save([
    comments.create({
      postId: p4.id,
      authorId: admin.id,
      content: '네, 재연결 직후 목록을 다시 받아와 id로 병합합니다.',
      createdAt: ago(4 * 60),
    }),
    comments.create({
      postId: p4.id,
      authorId: demo2.id,
      content: '오프라인 상태에서도 확인해 보고 싶네요.',
      createdAt: ago(3 * 60),
    }),
    comments.create({
      postId: p5.id,
      authorId: demo1.id,
      content: '공감합니다.',
      createdAt: ago(60),
    }),
  ]);

  // 로그인 직후 뱃지가 2로 보이도록 미읽음 2건(최근) + 읽음 3건을 남긴다.
  await notifications.save([
    notifications.create({
      recipientId: admin.id,
      actorId: demo1.id,
      postId: p1.id,
      commentId: c1.id,
      type: 'COMMENT',
      isRead: false,
      createdAt: ago(40),
    }),
    notifications.create({
      recipientId: admin.id,
      actorId: demo2.id,
      postId: p1.id,
      commentId: c2.id,
      type: 'COMMENT',
      isRead: false,
      createdAt: ago(12),
    }),
    notifications.create({
      recipientId: admin.id,
      actorId: demo1.id,
      postId: p2.id,
      commentId: c3.id,
      type: 'COMMENT',
      isRead: true,
      createdAt: ago(DAY),
    }),
    notifications.create({
      recipientId: admin.id,
      actorId: demo2.id,
      postId: p2.id,
      commentId: c4.id,
      type: 'COMMENT',
      isRead: true,
      createdAt: ago(20 * 60),
    }),
    notifications.create({
      recipientId: admin.id,
      actorId: demo1.id,
      postId: p3.id,
      commentId: c5.id,
      type: 'COMMENT',
      isRead: true,
      createdAt: ago(8 * 60),
    }),
  ]);

  console.log(
    '시드 완료: admin/admin (미읽음 알림 2건), demo1@pingboard.dev / demo2@pingboard.dev (비밀번호: demo1234)',
  );
  await dataSource.destroy();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
