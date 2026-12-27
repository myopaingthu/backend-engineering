import "reflect-metadata";
import { Controller, Get, Inject, Injectable, Module, NotFoundException, Param, ParseIntPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class EventsService {
  find(id: number) {
    if (id !== 7) throw new NotFoundException("no such event");
    return { id, name: "Jazz" };
  }
}

@Controller("events")
class EventsController {
  private readonly events: EventsService;
  constructor(@Inject(EventsService) events: EventsService) { this.events = events; }

  @Get(":id")
  one(@Param("id", ParseIntPipe) id: number) { return this.events.find(id); }
}

@Module({ controllers: [EventsController], providers: [EventsService] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
for (const id of ["7", "8", "x"]) {
  const res = await fetch(`${url}/events/${id}`);
  console.log(id, res.status, ((await res.json()) as { message?: string; name?: string }).message ?? "ok");
}
await app.close();
