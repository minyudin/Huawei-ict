package com.myoguard.common;

import com.baomidou.mybatisplus.core.metadata.IPage;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.List;
import java.util.function.Function;

@Getter
@AllArgsConstructor
public class PageResult<T> {
    private List<T> records;
    private long page;
    private long pageSize;
    private long total;
    private long pages;

    public static <E, T> PageResult<T> of(IPage<E> p, Function<E, T> mapper) {
        return new PageResult<>(p.getRecords().stream().map(mapper).toList(), p.getCurrent(), p.getSize(), p.getTotal(), p.getPages());
    }

    /** In-memory paging over a full list. */
    public static <T> PageResult<T> ofList(List<T> all, long page, long pageSize) {
        long p = Math.max(1, page);
        long size = Math.max(1, pageSize);
        int from = (int) Math.min(all.size(), (p - 1) * size);
        int to = (int) Math.min(all.size(), from + size);
        long pages = (all.size() + size - 1) / size;
        return new PageResult<>(all.subList(from, to), p, size, all.size(), pages);
    }
}
