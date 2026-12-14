-- 사용자마다 시간표 하나. 수업·교시 시간·점심·조회/청소/종례를 서버가 검증한 JSON 문자열로 통째로 저장하고 PUT에서 통째로 교체한다.
create table timetables (
    user_id    bigint primary key references users (id),
    content    varchar(32000) not null,
    updated_at timestamp with time zone not null
);
