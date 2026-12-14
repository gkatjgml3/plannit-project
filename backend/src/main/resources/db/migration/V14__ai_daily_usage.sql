-- 사진 분석(일정 사진 분석 + 시간표 사진 읽기)을 하루에 몇 번 썼는지 센다. 날짜는 Asia/Seoul 기준이다.
-- 사용자별 횟수와 전체 횟수를 따로 두어 Gemini 무료 한도를 지킨다.
create table ai_usage (
    user_id       bigint  not null references users (id) on delete cascade,
    usage_date    date    not null,
    request_count integer not null default 0,
    primary key (user_id, usage_date)
);

create table ai_usage_total (
    usage_date    date    primary key,
    request_count integer not null default 0
);
